import { EditorView, keymap, lineNumbers, highlightActiveLine, hoverTooltip, highlightActiveLineGutter, drawSelection, gutter, GutterMarker } from '@codemirror/view';
import { EditorState, Compartment, StateEffect, StateField, RangeSet } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap, acceptCompletion, closeCompletion, completionStatus, selectedCompletion, selectedCompletionIndex } from '@codemirror/autocomplete';
import { syntaxHighlighting, HighlightStyle, bracketMatching, indentOnInput, indentUnit } from '@codemirror/language';
import { searchKeymap, highlightSelectionMatches, search } from '@codemirror/search';
import { setDiagnostics } from '@codemirror/lint';
import { sql, SQLDialect } from '@codemirror/lang-sql';
import { tags as T } from '@lezer/highlight';
import { compile, DIALECT_NAMES } from './parser.js';
import { DOCS, DEMO, docOf, searchDocs } from './docs.js';
import { source, enterAccepts } from './complete.js';
import { EXAMPLES } from './examples.js';
import { Diagram, plural } from './diagram.js';
import workerSrc from 'sql-worker-src';

/* ---------- drobiazgi ---------- */
const h = (tag, at, ...ch) => { const e = document.createElement(tag); for (const k in at || {}) { const v = at[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v === true ? '' : v); } for (const c of ch.flat()) if (c != null && c !== false) e.append(c); return e; };
const IC = { plus: 'M8 3v10M3 8h10', right: 'M2.5 3h11v10h-11zM8 3v10', down: 'M2.5 3h11v10h-11zM2.5 8h11', x: 'M4 4l8 8M12 4l-8 8', zoom: 'M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3', dots: 'M8 3.5v.01M8 8v.01M8 12.5v.01', open: 'M2.5 12.5v-9h4l1.5 2h5.500v7z', save: 'M3 3h8l2 2v8H3zM5.500 3v3.500h4V3M5.500 13V9.500h5V13', fit: 'M2.500 5.500v-3h3M10.500 2.500h3v3M13.500 10.500v3h-3M5.500 13.500h-3v-3M6 6h4v4H6z', grid: 'M2.500 2.500h4v4h-4zM9.500 9.500h4v4h-4zM6.500 4.500h5v5', minus: 'M3 8h10', text: 'M3 4h10M3 8h10M3 12h6', sheet: 'M4 2.500h5.500l3 3v8H4zM9.500 2.500v3h3', export: 'M8 2.500v7M5 6.500l3 3 3-3M3 11v2.500h10V11', side: 'M2.500 3h11v10h-11zM6 3v10' };
const icon = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', IC[n]); s.append(p); return s; };
const btn = (ic, title, fn, label) => h('button', { class: 'b' + (label ? ' lab' : ''), type: 'button', title, 'aria-label': title, onclick: fn }, icon(ic), label && h('span', {}, label));
const uid = () => Math.random().toString(36).slice(2, 10);
const debounce = (f, ms) => { let t; const g = (...a) => { clearTimeout(t); t = setTimeout(() => { t = 0; f(...a); }, ms); }; g.flush = () => { if (t) { clearTimeout(t); t = 0; f(); } }; return g; };

/* ---------- połączenie z oknem programu ---------- */
const wv = window.chrome?.webview; const waits = new Map(); let mid = 0;
wv?.addEventListener('message', ({ data }) => { if (data.cmd === 'flush') { save.flush(); wv.postMessage({ id: 0, cmd: 'flushed' }); return; } waits.get(data.id)?.(data); waits.delete(data.id); });
const host = (cmd, arg = {}) => new Promise(r => { const id = ++mid; waits.set(id, r); wv.postMessage({ id, cmd, ...arg }); });
async function loadState() { try { const s = wv ? (await host('load')).text : localStorage.relacja; return s ? JSON.parse(s) : null; } catch { return null; } }
function download(name, blob) { const a = h('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
async function saveFile(name, data, { b64 = false, path = null } = {}) {
  if (wv) { const r = await host('save', { name, data, b64, path }); if (r.error) toast('Nie udało się zapisać pliku: ' + r.error); return r.path || null; }
  download(name, b64 ? new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]) : new Blob([data], { type: 'text/plain' })); return null;
}

/* ---------- bazy ---------- */
const wurl = URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' }));
const TIMEOUT = 5000;
class Db {
  constructor(o) { Object.assign(this, { id: uid(), name: 'baza', sql: '', dialect: 'auto', pos: {}, pinned: false, path: null }, o); this.subs = new Set(); this.exec = null; this.busy = false; this.log = []; this.last = 0; this.ver = 0; this.parse(); }
  json() { const { id, name, sql, dialect, pos, pinned, path } = this; return { id, name, sql, dialect, pos: pinned ? pos : {}, pinned, path }; }
  emit(e) { for (const f of [...this.subs]) f(e); renderSide(); }
  parse() { try { this.model = compile(this.sql, { dialect: this.dialect }); } catch (e) { console.error(e); this.model = { ...(this.model || { tables: [], views: [], rels: [], ops: [], stmts: [], dialect: 'sql' }), diags: [{ s: 0, e: 1, sev: 'error', msg: 'Nie udało się przeanalizować skryptu: ' + e.message }] }; } }
  setSql(s) {
    // przesuń uwagi z poprzedniego wykonania, żeby nie migały podczas pisania
    const o = this.sql, d = s.length - o.length; let a = 0, z = 0; const lim = Math.min(o.length, s.length); while (a < lim && o[a] === s[a]) a++; while (z < lim - a && o[o.length - 1 - z] === s[s.length - 1 - z]) z++;
    if (this.exec) { const mv = l => l.flatMap(x => x.e < a ? [x] : x.s > o.length - z ? [{ ...x, s: x.s + d, e: x.e + d }] : []); this.exec.diags = mv(this.exec.diags); }
    this.sql = s; this.ver++; save(); this.parse(); this.emit('model'); this.schedule(); }
  schedule(now) { clearTimeout(this.t); this.t = setTimeout(() => this.run(), now ? 0 : Math.max(160, Math.min(1500, this.last * 1.5))); }
  call(msg) {
    return new Promise(res => {
      if (!this.w) { this.w = new Worker(wurl); this.w.onmessage = ({ data }) => { const c = this.calls.get(data.id); if (data.step) { if (c) { c.step = data.step; if (data.res) (c.part ||= []).push(data.res); } return; } this.calls.delete(data.id); if (c) { clearTimeout(c.t); c.res(data); } }; this.w.onerror = e => this.kill('Błąd silnika: ' + e.message); this.calls = new Map(); }
      const id = ++mid; this.calls.set(id, { res, t: setTimeout(() => this.kill(`Przerwano po ${TIMEOUT / 1000} s. Sprawdź, czy zapytanie się nie zapętla`), TIMEOUT) }); this.w.postMessage({ id, ...msg });
    });
  }
  kill(why) { this.w?.terminate(); this.w = null; const c = this.calls; this.calls = new Map(); for (const x of c?.values() || []) { clearTimeout(x.t); x.res({ fatal: why, step: x.step, part: x.part }); } }
  async run() {
    if (this.busy) { // nowszy tekst: nie czekaj na długie, nieaktualne wykonanie
      this.again = true; clearTimeout(this.kt); this.kt = setTimeout(() => this.busy && this.again && this.kill('nieaktualne'), Math.max(0, 1200 - (performance.now() - this.t0))); return;
    }
    this.t0 = performance.now(); this.busy = true; this.again = false; this.emit('busy'); const ver = this.ver, m = this.model;
    const r = await this.call({ type: 'compile', ops: m.ops, tables: m.tables.map(t => t.name) }); this.busy = false; clearTimeout(this.kt);
    if (this.dead) return this.kill();
    if (r.fatal) { if (ver === this.ver) this.last = TIMEOUT; r.diags = [{ s: r.step?.[0] ?? 0, e: r.step?.[1] ?? 0, sev: 'error', msg: r.fatal, whole: true }]; r.results = r.part || []; r.inspect = this.exec?.inspect || {}; r.counts = this.exec?.counts || {}; r.changes = 0; r.ms = 0; } else this.last = r.ms;
    if (ver === this.ver) { this.exec = r; this.emit('exec'); } else this.again = true;
    if (this.again) this.schedule(true); else if (!views.has(this.id)) this.kill();
  }
  get diags() { const a = this.model.diags, seen = new Set(a.filter(d => d.sev === 'error').map(d => d.s)); return [...a, ...(this.exec?.diags || []).filter(d => !seen.has(d.s))].sort((x, y) => x.s - y.s); }
  get errors() { return this.diags.filter(d => d.sev === 'error').length; }
  view() {
    const err = this.diags.filter(d => d.sev === 'error'); const ins = this.exec?.inspect || {}; const bad = t => err.some(d => d.s >= t.stmtS && d.s <= t.stmtE);
    const fill = t => (t.dynamic || t.view) && ins[t.id] ? { ...t, columns: ins[t.id].map(c => ({ ...c, type: (c.type || '').toUpperCase() })) } : t;
    return { tables: [...this.model.tables.map(t => ({ ...fill(t), count: this.exec?.counts?.[t.id], err: bad(t) })), ...this.model.views.map(t => ({ ...fill(t), err: bad(t) }))], rels: this.model.rels };
  }
}

/* ---------- edytor ---------- */
const KW = 'add all alter and any as asc autoincrement auto_increment begin between by cascade case check collate column comment commit constraint create cross database default delete desc describe distinct drop else end engine enum escape except exec exists explain fetch first for foreign from full function generated go grant group having identity if ignore in index inner insert intersect into is join key left like limit modify natural next no not null offset on only or order outer pragma primary procedure references rename replace restrict returning right rollback row rows schema select set show table temporary then to top transaction trigger truncate union unique update use using values view when where with without';
const TY = 'int integer tinyint smallint mediumint bigint serial bigserial decimal numeric number float real double precision money bit bool boolean char varchar varchar2 nchar nvarchar text tinytext mediumtext longtext clob date time datetime datetime2 timestamp timestamptz year interval blob binary varbinary bytea uuid uniqueidentifier json jsonb xml unsigned';
const FNS = 'count sum avg min max round coalesce ifnull isnull nullif concat upper lower length len substring trim now getdate curdate current_date current_timestamp year month day datediff date_add abs cast row_number rank over partition';
const mkDialect = d => SQLDialect.define({ keywords: KW, types: TY, builtin: FNS, identifierQuotes: d === 'mssql' ? '"`' : '"`', backslashEscapes: d === 'mysql', hashComments: d === 'mysql', doubleDollarQuotedStrings: d === 'postgres', charSetCasts: true, slashComments: false });
const dialects = {};
const hl = HighlightStyle.define([
  { tag: T.keyword, color: '#8CC4FF', fontWeight: '600' }, { tag: [T.typeName, T.standard(T.name)], color: '#7FDCC4' }, { tag: [T.string, T.special(T.string)], color: '#F5BE8A' }, { tag: [T.number, T.bool, T.null], color: '#FFD36B' }, { tag: [T.lineComment, T.blockComment], color: '#8199AF', fontStyle: 'italic' }, { tag: [T.operator, T.punctuation, T.paren, T.squareBracket], color: '#9FB4C7' },
]);
const phrases = { Find: 'Znajdź', Replace: 'Zamień na', next: 'następny', previous: 'poprzedni', all: 'wszystkie', 'match case': 'wielkość liter', regexp: 'wyrażenie reg.', 'by word': 'całe słowa', replace: 'zamień', 'replace all': 'zamień wszystko', close: 'zamknij', 'No diagnostics': 'Brak problemów', 'current match': 'bieżące', 'on line': 'w wierszu', 'Go to line': 'Idź do wiersza', go: 'idź' };
const wordAt = (st, pos) => { const l = st.doc.lineAt(pos), t = l.text; let a = pos - l.from, b = a; while (a && /[\w]/.test(t[a - 1])) a--; while (b < t.length && /[\w]/.test(t[b])) b++; if (a === b) return null; const w = t.slice(a, b), nx = /^\s+(\w+)(?:\s+(\w+))?/.exec(t.slice(b)), pv = /(\w+)\s+$/.exec(t.slice(0, a)); return { from: l.from + a, to: l.from + b, doc: (nx?.[2] && docOf(`${w} ${nx[1]} ${nx[2]}`)) || (nx && docOf(`${w} ${nx[1]}`)) || (pv && docOf(`${pv[1]} ${w}`)) || docOf(w) }; };
const hoverDoc = (v, pos) => { const w = wordAt(v.state, pos); if (!w?.doc || views.get(focus)?.db.model.tables.some(t => t.columns.some(c => c.name === v.state.sliceDoc(w.from, w.to)))) return null; return { pos: w.from, end: w.to, create: () => ({ dom: h('div', { class: 'cinfo hov' }, h('b', {}, w.doc.name), h('p', {}, w.doc.desc), h('pre', {}, w.doc.syntax), h('button', { type: 'button', onclick: () => openDocs(w.doc) }, 'Pełny opis (F1)')) }) }; };
class Mark extends GutterMarker { constructor(k, t) { super(); this.k = k; this.t = t; } eq(o) { return o.k === this.k && o.t === this.t; } toDOM() { return h('span', { class: 'st ' + this.k, title: this.t }, { ok: '✓', bad: '✕', skip: '–', wait: '·' }[this.k]); } }
const setMarks = StateEffect.define();
const marks = StateField.define({ create: () => RangeSet.empty, update(v, tr) { v = v.map(tr.changes); for (const e of tr.effects) if (e.is(setMarks)) v = e.value; return v; } });

/* ---------- widok jednej bazy ---------- */
class PaneView {
  constructor(db) {
    this.db = db; this.tab = 'wyniki'; this.hist = []; this.hi = 0; this.schemaSig = '';
    this.name = h('span', { class: 'pname' }); this.state = h('span', { class: 'pstate', role: 'status' });
    this.dsel = h('select', { class: 'dsel', title: 'Dialekt SQL', 'aria-label': 'Dialekt SQL', onchange: e => { db.dialect = e.target.value; save(); db.ver++; db.parse(); db.emit('model'); db.schedule(true); } }, h('option', { value: 'auto' }), ...Object.entries(DIALECT_NAMES).filter(([k]) => k !== 'sql').map(([k, v]) => h('option', { value: k }, v))); this.dsel.value = db.dialect;
    this.head = h('header', { class: 'phead' }, this.name, this.dsel, this.state, h('span', { class: 'sp' }),
      btn('open', 'Otwórz plik .sql w tej bazie', () => openInto(db)), btn('save', 'Zapisz jako plik .sql (Ctrl+S)', () => saveSql(db)), h('i', { class: 'sep' }), btn('right', 'Podziel w prawo (Ctrl+B, V)', () => splitPane(db.id, 'row')), btn('down', 'Podziel w dół (Ctrl+B, −)', () => splitPane(db.id, 'col')), btn('zoom', 'Powiększ panel (Ctrl+B, Z)', () => zoomPane(db.id)), this.xb = btn('x', 'Zamknij panel (Ctrl+B, X)', () => closePane(db.id)));
    this.ed = h('div', { class: 'ed' }); this.out = h('div', { class: 'out', tabindex: 0 });
    this.tabs = h('div', { class: 'tabs', role: 'tablist' }); this.tabB = {}; for (const [k, l] of [['wyniki', 'Wyniki'], ['problemy', 'Problemy'], ['konsola', 'Konsola']]) this.tabs.append(this.tabB[k] = h('button', { role: 'tab', type: 'button', onclick: () => this.setTab(k, true) }, l));
    this.sum = h('span', { class: 'sum' }); this.tabs.append(h('span', { class: 'sp' }), this.sum);
    this.input = h('input', { class: 'cin', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Polecenie SQL', placeholder: 'np. SELECT * FROM …  albo help', onkeydown: e => this.key(e) }); this.prompt = h('label', { class: 'cline' }, h('span', { class: 'ps1' }), this.input); this.clog = h('div', { class: 'clog' });
    this.res = h('div', { class: 'res' }); this.prob = h('div', { class: 'prob' }); this.con = h('div', { class: 'con', onclick: () => { if (!String(getSelection())) this.input.focus(); } }, this.clog, this.prompt); this.out.append(this.res, this.prob, this.con);
    this.term = h('section', { class: 'term', 'aria-label': 'Wynik' }, this.tabs, this.out);
    this.left = h('div', { class: 'left' }, this.ed, bar('row', this, '--eh', () => this.left, .15, .85, 'eh'), this.term);
    this.sheet = h('div', { class: 'dia' }); this.zl = h('button', { class: 'b zl', type: 'button', title: 'Dopasuj do okna', onclick: () => this.dg.fit() });
    this.tool = h('div', { class: 'dtool' }, btn('grid', 'Ułóż tabele automatycznie', () => { this.dg.arrange(); }, 'Ułóż'), this.descB = btn('text', 'Pokaż lub ukryj opisy', () => { opts.desc = !opts.desc; applyOpts(); }, 'Opisy'), this.themeB = btn('sheet', 'Jasny lub niebieski arkusz', () => { opts.theme = opts.theme === 'kalka' ? 'papier' : 'kalka'; applyOpts(); }, 'Arkusz'), btn('export', 'Eksportuj', e => menu(e.currentTarget, [['Diagram jako PNG', () => this.expPng()], ['Diagram jako SVG', () => this.expSvg()], ['Baza SQLite (.db)', () => this.expDb()]]), 'Eksport'), h('i', { class: 'sep' }), btn('minus', 'Pomniejsz', () => this.dg.zoom(1 / 1.25, undefined, undefined, true)), this.zl, btn('plus', 'Powiększ', () => this.dg.zoom(1.25, undefined, undefined, true)));
    this.empty = h('div', { class: 'dempty' }, h('p', {}, 'Napisz CREATE TABLE po lewej, a tabela pojawi się tutaj.'), h('button', { class: 'pri', type: 'button', onclick: () => { this.cm.dispatch({ changes: { from: 0, to: this.cm.state.doc.length, insert: START }, selection: { anchor: START.indexOf('  nazwa') } }); this.cm.focus(); } }, 'Wstaw pierwszą tabelę'));
    this.legend = h('div', { class: 'legend', html: '<span><b class="k pk"></b>klucz główny</span><span><b class="k fk"></b>klucz obcy</span><span><svg viewBox="0 0 34 10"><path d="M18 5H34" /><path class="f" d="M0 5l9-4.500 9 4.500-9 4.500z"/></svg>usuwane razem (CASCADE)</span><span><i>1</i> dokładnie jeden</span><span><i>0..*</i> dowolnie wiele</span>' });
    this.right = h('section', { class: 'right', 'aria-label': 'Diagram' }, this.sheet, this.tool, this.empty, this.legend);
    this.body = h('div', { class: 'pbody' }, this.left, bar('col', this, '--lw', () => this.body, .2, .8, 'lw'), this.right); this.el = h('article', { class: 'pane', 'data-db': db.id }, this.head, this.body); this.el.style.setProperty('--lw', opts.lw); this.el.style.setProperty('--eh', opts.eh);
    this.el.addEventListener('pointerdown', () => focusPane(db.id), true); this.el.addEventListener('focusin', () => focusPane(db.id));
    this.lang = new Compartment(); this.cm = new EditorView({ state: db.edState || this.mkState(), parent: this.ed }); if (db.edState) this.lang = db.edLang;
    this.dg = new Diagram(this.sheet, { pick: t => t && this.goto(t.s, t.e), zoom: k => { this.zl.textContent = Math.round(k * 100) + '%'; }, moved: () => { db.pos = this.dg.pos; db.pinned = this.dg.pinned; save(); } }); this.dg.pos = { ...db.pos }; this.dg.pinned = db.pinned; this.dg.opts = { desc: opts.desc, theme: opts.theme }; this.dg.bg();
    this.ro = new ResizeObserver(() => this.el.classList.toggle('narrow', this.el.clientWidth < 720 && this.el.clientHeight > 560)); this.ro.observe(this.el);
    this.on = e => this.refresh(e); db.subs.add(this.on); this.opt(); this.setTab('wyniki'); this.refresh('model'); if (db.exec) this.refresh('exec'); db.schedule(true);
  }
  mkState() {
    const db = this.db; db.edLang = this.lang; return EditorState.create({ doc: db.sql, extensions: [marks, gutter({ class: 'cm-st', markers: v => v.state.field(marks) }), lineNumbers(), highlightActiveLineGutter(), history(), drawSelection(), EditorState.allowMultipleSelections.of(true), indentOnInput(), indentUnit.of('  '), bracketMatching(), EditorView.inputHandler.of((v, from, to, text) => { // „)” na początku wiersza wraca do wcięcia wiersza z „(”
        if (text !== ')' || from !== to) return false; const l = v.state.doc.lineAt(from), lead = v.state.sliceDoc(l.from, from); if (!lead || /\S/.test(lead)) return false; const t = v.state.sliceDoc(0, from); let d = 0, i = t.length - 1; for (; i >= 0; i--) { if (t[i] === ')') d++; else if (t[i] === '(' && !d--) break; } if (i < 0) return false;
        const ind = /^\s*/.exec(v.state.doc.lineAt(i).text)[0]; v.dispatch({ changes: { from: l.from, to: from, insert: ind + ')' }, selection: { anchor: l.from + ind.length + 1 }, userEvent: 'input.type' }); return true; }), closeBrackets(), EditorState.languageData.of(() => [{ closeBrackets: { brackets: ["'", '"', '`'] } }]), autocompletion({ icons: false, defaultKeymap: false, override: [source(db)], activateOnTypingDelay: 60, maxRenderedOptions: 60 }), hoverTooltip(hoverDoc, { hoverTime: 500 }), highlightActiveLine(), highlightSelectionMatches(), search({ top: true }), syntaxHighlighting(hl), EditorState.phrases.of(phrases), this.lang.of([]),
      EditorView.contentAttributes.of({ 'aria-label': 'Edytor SQL', spellcheck: 'false' }),
      keymap.of([...completionKeymap.filter(k => k.key !== 'Enter'), { key: 'Tab', run: acceptCompletion }, { key: 'Enter', run: v => { const c = selectedCompletion(v.state); if (completionStatus(v.state) !== 'active' || !c) return false; const p = v.state.selection.main.head, w = /[\p{L}\p{N}_$#@]*$/u.exec(v.state.sliceDoc(Math.max(0, p - 80), p))[0]; if (enterAccepts(w, c.label, selectedCompletionIndex(v.state))) return acceptCompletion(v); closeCompletion(v); return false; } }, { key: 'Mod-Enter', run: () => { const v = views.get(db.id); v?.setTab('wyniki'); v && (v.follow = true); db.schedule(true); return true; } }, ...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, indentWithTab]),
      EditorView.updateListener.of(u => { if (u.docChanged) db.setSql(u.state.doc.toString()); if (u.docChanged || u.selectionSet) views.get(db.id)?.cursor(); })] });
  }
  destroy() { this.db.edState = this.cm.state; this.db.subs.delete(this.on); this.ro.disconnect(); this.dg.destroy(); this.cm.destroy(); this.el.remove(); if (!this.db.busy) this.db.kill(); }
  opt() { this.descB.setAttribute('aria-pressed', opts.desc); this.themeB.setAttribute('aria-pressed', opts.theme === 'papier'); this.right.dataset.theme = opts.theme; }
  cursor() { const p = this.cm.state.selection.main.head; const t = [...this.db.model.tables, ...this.db.model.views].find(t => p >= t.stmtS && p <= t.stmtE); if ((t?.id || null) !== this.dg.sel) { this.dg.select(t?.id || null); } }
  goto(s, e) { const n = this.cm.state.doc.length; s = Math.min(s, n); e = Math.min(e, n); this.cm.dispatch({ selection: { anchor: s, head: e }, effects: EditorView.scrollIntoView(s, { y: 'center' }) }); this.cm.focus(); }
  setTab(k, user) { this.tab = k; for (const x in this.tabB) { this.tabB[x].setAttribute('aria-selected', x === k); } this.res.hidden = k !== 'wyniki'; this.prob.hidden = k !== 'problemy'; this.con.hidden = k !== 'konsola'; if (user && k === 'konsola') this.input.focus(); }
  refresh(e) {
    const db = this.db, m = db.model, D = db.diags; this.name.textContent = db.name; this.prompt.firstChild.textContent = db.name + '>'; this.dsel.options[0].textContent = db.dialect === 'auto' ? `${DIALECT_NAMES[m.dialect]} (wykryty)` : 'Wykryj sam';
    const er = db.errors; this.state.className = 'pstate ' + (er ? 'bad' : db.busy ? 'run' : 'ok'); this.state.textContent = er ? plural(er, 'błąd', 'błędy', 'błędów') : db.busy && !db.exec ? 'kompiluje' : 'bez błędów';
    const pn = D.filter(d => d.sev !== 'info').length; this.tabB.problemy.textContent = pn ? `Problemy (${pn})` : 'Problemy'; this.tabB.problemy.classList.toggle('bad', er > 0);
    if (e === 'busy') return;
    // schemat do podpowiedzi
    const v = db.view(), schema = {}; for (const t of v.tables) schema[t.name] = t.columns.map(c => c.name); const sig = m.dialect + JSON.stringify(schema);
    // aktualizacja edytora poza bieżącą transakcją
    queueMicrotask(() => {
      if (!this.cm.dom.isConnected && !views.has(db.id)) return; const n = this.cm.state.doc.length; if (n !== db.sql.length) return; const ef = [];
      if (sig !== this.schemaSig) { this.schemaSig = sig; ef.push(this.lang.reconfigure(sql({ dialect: dialects[m.dialect] ||= mkDialect(m.dialect), schema, upperCaseKeywords: true }))); }
      const mk = []; let ln = 0; for (const s of m.stmts) { const l = this.cm.state.doc.lineAt(Math.min(s.s, n)); if (l.number === ln) continue; ln = l.number; const ds = D.filter(d => d.s >= s.s && d.s <= s.e && d.sev !== 'warning'); const bad = ds.find(d => d.sev === 'error'); const k = bad ? 'bad' : ds.some(d => /pomija|Pominięt|pominięt/.test(d.msg)) ? 'skip' : e === 'exec' || (db.exec && !db.busy) ? 'ok' : 'wait'; mk.push(new Mark(k, bad ? bad.msg : { ok: 'Wykonane', skip: 'Pominięte w podglądzie', wait: 'Czeka na wykonanie' }[k]).range(l.from)); }
      ef.push(setMarks.of(RangeSet.of(mk, true))); this.cm.dispatch({ effects: ef });
      const cd = D.filter(d => !(d.sev === 'info' && !d.msg)).map(d => { let a = Math.max(0, Math.min(d.s, n)), b = Math.max(a, Math.min(d.e, n)); if (d.whole) b = Math.min(b, this.cm.state.doc.lineAt(a).to); if (a === b) a = Math.max(0, a - 1); return { from: a, to: b, severity: d.sev, message: d.msg }; }); this.cm.dispatch(setDiagnostics(this.cm.state, cd));
    });
    this.dg.update(v); this.empty.hidden = v.tables.length > 0; this.tool.hidden = !v.tables.length; this.legend.hidden = !v.tables.length; this.cursor(); this.problems(D); if (e === 'exec') this.results();
  }
  line(p) { const d = this.db.sql; let n = 1, c = 0; for (let i = d.indexOf('\n'); i >= 0 && i < p; i = d.indexOf('\n', i + 1)) { n++; c = i + 1; } return [n, p - c + 1]; }
  problems(D) {
    const S = { error: 'błąd', warning: 'ostrzeżenie', info: 'uwaga' }; this.prob.replaceChildren(...(D.length ? D.map(d => { const [l, c] = this.line(d.s); return h('button', { type: 'button', class: 'pr ' + d.sev, onclick: () => this.goto(d.s, d.whole ? d.s : d.e) }, h('span', { class: 'loc' }, `${l}:${c}`), h('span', { class: 'sv' }, S[d.sev]), h('span', { class: 'msg' }, d.msg)); }) : [h('p', { class: 'hint' }, 'Skrypt kompiluje się bez uwag.')]));
  }
  results() {
    const db = this.db, r = db.exec; this.sum.textContent = r.fatal ? '' : `${plural(db.model.statements || 0, 'polecenie', 'polecenia', 'poleceń')} w ${r.ms < 1 ? '<1' : Math.round(r.ms)} ms`; const kids = []; const y = this.out.scrollTop;
    const ers = db.diags.filter(d => d.sev === 'error'); if (ers.length) kids.push(h('button', { type: 'button', class: 'pr error', onclick: () => this.goto(ers[0].s, ers[0].whole ? ers[0].s : ers[0].e) }, h('span', { class: 'loc' }, this.line(ers[0].s).join(':')), h('span', { class: 'msg' }, ers[0].msg + (ers.length > 1 ? ` (i ${ers.length - 1} więcej)` : ''))));
    if (!r.results.length && !ers.length) kids.push(h('p', { class: 'hint' }, db.model.statements ? `Wykonano.${r.changes ? ` Zmienione wiersze: ${r.changes}.` : ''} Dopisz SELECT, żeby zobaczyć dane.` : 'Pusty skrypt. Wyniki zapytań SELECT pojawią się tutaj na bieżąco.'));
    let foc = null; const p = this.cm.state.selection.main.head; for (const q of r.results) { const e = this.table(q, true); if (p >= q.s && p <= q.e + 1) foc = e; kids.push(e); } this.res.replaceChildren(...kids); this.out.scrollTop = y; if (this.follow || r.results.length && this.nres !== r.results.length) (this.follow ? foc : this.res.lastElementChild)?.scrollIntoView({ block: 'nearest' }); this.nres = r.results.length; this.follow = false;
  }
  table(q, link) {
    const num = q.cols.map((_, i) => q.rows.length && q.rows.every(r => r[i] === null || typeof r[i] === 'number')); const tot = q.capped ? `ponad ${q.total}` : null;
    return h('div', { class: 'rs' }, h(link ? 'button' : 'div', { class: 'rq', type: link ? 'button' : null, onclick: link ? () => this.goto(q.s, q.s) : null }, h('span', { class: 'rl' }, q.label || ''), h('span', { class: 'rn' }, tot ? tot + ' wierszy' : plural(q.total, 'wiersz', 'wiersze', 'wierszy'))),
      q.cols.length ? h('div', { class: 'tw' }, h('table', {}, h('thead', {}, h('tr', {}, q.cols.map((c, i) => h('th', { class: num[i] ? 'n' : '' }, c)))), h('tbody', {}, q.rows.map(r => h('tr', {}, r.map((v, i) => h('td', { class: (num[i] ? 'n' : '') + (v === null ? ' nul' : '') }, v === null ? 'NULL' : String(v).length > 300 ? String(v).slice(0, 300) + '…' : String(v)))))))) : null, q.total > q.rows.length ? h('p', { class: 'hint' }, `Pokazano pierwsze ${q.rows.length}.`) : null);
  }
  say(...n) { this.clog.append(...n); while (this.clog.childElementCount > 200) this.clog.firstChild.remove(); this.out.scrollTop = 1e9; }
  async key(e) {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const n = this.hi + (e.key === 'ArrowUp' ? -1 : 1); if (n >= 0 && n <= this.hist.length) { this.hi = n; this.input.value = this.hist[n] || ''; } e.preventDefault(); return; }
    if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); this.clog.replaceChildren(); return; } if (e.key !== 'Enter') return; const t = this.input.value.trim(); if (!t) return; this.input.value = ''; if (this.hist.at(-1) !== t) this.hist.push(t); this.hi = this.hist.length; this.say(h('div', { class: 'cmd' }, h('span', { class: 'ps1' }, this.db.name + '>'), ' ' + t)); const w = t.replace(/;$/, '').toLowerCase(), db = this.db; const p = (s, c = 'hint') => this.say(h('p', { class: c }, s));
    if (w === 'help' || w === '\\?') return p('SELECT …  pokazuje dane\nCREATE, ALTER, DROP, INSERT, UPDATE, DELETE  dopisuje polecenie na końcu skryptu\ntables  lista tabel\ndescribe tabela  kolumny tabeli\nclear  czyści konsolę'); if (w === 'clear' || w === 'cls') return this.clog.replaceChildren();
    const src = w === 'tables' || w === '\\dt' || w === '.tables' ? 'SHOW TABLES' : t; const m = compile(src, { dialect: db.model.dialect, base: db.model.raw }); const er = m.diags.filter(d => d.sev === 'error'); if (er.length) { er.forEach(d => p(d.msg, 'cerr')); return; } if (!m.ops.length) return p(m.diags[0]?.msg || 'Nic do wykonania.');
    if (m.ops.every(o => o.kind === 'query')) { const r = await db.call({ type: 'adhoc', ops: m.ops }); if (r.fatal) { p(r.fatal, 'cerr'); db.schedule(true); return; } r.results.forEach(q => this.say(this.table({ ...q, label: '' }))); r.diags.forEach(d => p(d.msg, 'cerr')); return; }
    const n = this.cm.state.doc.length, tail = db.sql, ls = db.model.stmts.at(-1), ch = [{ from: n, insert: (n && !tail.endsWith('\n') ? '\n' : '') + t.replace(/;?\s*$/, ';') + '\n' }]; if (ls && !ls.term) ch.unshift({ from: ls.e, insert: ';' });
    this.cm.dispatch({ changes: ch }); this.cm.dispatch({ effects: EditorView.scrollIntoView(this.cm.state.doc.length) }); p('Dopisano na końcu skryptu.');
    const at = n; const f = ev => { if (ev !== 'exec') return; db.subs.delete(f); const bad = db.diags.filter(d => d.sev === 'error' && d.s >= at); bad.forEach(d => p(d.msg, 'cerr')); }; db.subs.add(f);
  }
  async expPng() { const d = await this.dg.toPng(); d ? done(await saveFile(this.db.name + '.png', d, { b64: true })) : toast('Diagram jest pusty.'); }
  async expSvg() { const d = this.dg.toSvg(); d ? done(await saveFile(this.db.name + '.svg', d.text)) : toast('Diagram jest pusty.'); }
  async expDb() { const r = await this.db.call({ type: 'export' }); if (r.fatal) return toast(r.fatal); let s = ''; for (let i = 0; i < r.bytes.length; i += 32768) s += String.fromCharCode(...r.bytes.subarray(i, i + 32768)); done(await saveFile(this.db.name + '.db', btoa(s), { b64: true })); }
}
const START = `-- Opis tabeli\nCREATE TABLE klienci (\n  id     INT PRIMARY KEY,\n  nazwa  VARCHAR(100) NOT NULL  -- opis kolumny\n);\n`;
const done = p => p && toast('Zapisano: ' + p);
function bar(dir, view, prop, box, min, max, key) {
  const set = f => { opts[key] = (Math.max(min, Math.min(max, f)) * 100).toFixed(2) + '%'; for (const v of views.values()) v.el.style.setProperty(prop, opts[key]); save(); };
  const e = h('div', { class: 'bar ' + dir, role: 'separator', tabindex: 0, 'aria-label': 'Zmień rozmiar', 'aria-orientation': dir === 'col' ? 'vertical' : 'horizontal' }); const hor = () => dir === 'col' && !view.el.classList.contains('narrow');
  e.addEventListener('pointerdown', d => { d.preventDefault(); e.setPointerCapture(d.pointerId); const mv = m => { const r = box().getBoundingClientRect(); set(hor() ? (m.clientX - r.left) / r.width : (m.clientY - r.top) / r.height); }; const up = () => { e.removeEventListener('pointermove', mv); e.removeEventListener('pointerup', up); }; e.addEventListener('pointermove', mv); e.addEventListener('pointerup', up); });
  e.addEventListener('keydown', k => { const d = { ArrowLeft: -2, ArrowUp: -2, ArrowRight: 2, ArrowDown: 2 }[k.key]; if (d) { k.preventDefault(); set((parseFloat(opts[key]) + d) / 100); } }); return e;
}

/* ---------- stan aplikacji i panele ---------- */
const opts = { desc: true, theme: 'kalka', side: true, lw: '39%', eh: '66%' }; let dbs = [], tree = null, focus = null, zoomed = null; const views = new Map(); let ready = false;
const save = debounce(() => { if (!ready) return; const s = JSON.stringify({ v: 1, dbs: dbs.map(d => d.json()), tree, focus, opts }); if (wv) wv.postMessage({ id: 0, cmd: 'store', text: s }); else try { localStorage.relacja = s; } catch { } }, 300);
const leaves = (t, o = []) => { if (!t) return o; if (t.db) o.push(t.db); else leaves(t.a, o), leaves(t.b, o); return o; };
const swap = (t, id, f) => !t ? t : t.db ? (t.db === id ? f(t) : t) : (() => { const a = swap(t.a, id, f), b = swap(t.b, id, f); return a && b ? { ...t, a, b } : a || b; })();
const $ = s => document.querySelector(s); const dbOf = id => dbs.find(d => d.id === id);
function applyOpts() { for (const v of views.values()) { v.opt(); v.dg.setOpts({ desc: opts.desc, theme: opts.theme }); } document.body.classList.toggle('noside', !opts.side); save(); }
function renderPanes() {
  const ids = leaves(tree); if (zoomed && !ids.includes(zoomed)) zoomed = null; for (const [k, v] of [...views]) if (!ids.includes(k)) { views.delete(k); v.destroy(); }
  const scroll = new Map([...views].map(([k, v]) => [k, v.cm.scrollDOM.scrollTop]));
  const build = t => { if (t.db) { let v = views.get(t.db); if (!v) { v = new PaneView(dbOf(t.db)); views.set(t.db, v); } return v.el; } const a = build(t.a), b = build(t.b), sep = h('div', { class: 'bar pn ' + (t.dir === 'row' ? 'col' : 'row'), role: 'separator', 'aria-label': 'Zmień rozmiar panelu' }); const w = h('div', { class: 'split ' + t.dir }, a, sep, b); w.style.setProperty('--r', t.r || .5);
    sep.addEventListener('pointerdown', d => { d.preventDefault(); sep.setPointerCapture(d.pointerId); const mv = m => { const r = w.getBoundingClientRect(); t.r = Math.max(.15, Math.min(.85, t.dir === 'row' ? (m.clientX - r.left) / r.width : (m.clientY - r.top) / r.height)); w.style.setProperty('--r', t.r); }; const up = () => { sep.removeEventListener('pointermove', mv); sep.removeEventListener('pointerup', up); save(); }; sep.addEventListener('pointermove', mv); sep.addEventListener('pointerup', up); }); return w; };
  $('#panes').replaceChildren(tree ? build(zoomed ? { db: zoomed } : tree) : h('div', { class: 'none' }, h('p', {}, 'Nie ma żadnej bazy.'), h('button', { class: 'pri', type: 'button', onclick: e => newMenu(e.currentTarget) }, 'Nowa baza')));
  for (const [k, v] of views) { if (scroll.has(k)) v.cm.scrollDOM.scrollTop = scroll.get(k); v.xb.hidden = ids.length < 2; v.el.classList.toggle('zoomed', zoomed === k); v.cm.requestMeasure(); }
  markFocus(); renderSide(); save();
}
function markFocus() { const many = leaves(tree).length > 1; for (const [k, v] of views) v.el.classList.toggle('focus', many && k === focus); }
function focusPane(id) { if (focus === id) return; focus = id; markFocus(); renderSide(); save(); }
function show(id, edit = true) { if (!dbOf(id)) return; const vis = leaves(tree); if (!vis.includes(id)) { const f = vis.includes(focus) ? focus : vis[0]; tree = f ? swap(tree, f, () => ({ db: id })) : { db: id }; if (zoomed) zoomed = id; } else if (zoomed) zoomed = id; focus = id; renderPanes(); if (edit) views.get(id)?.cm.focus(); }
function splitPane(id, dir, other) { const bx = views.get(id)?.el.getBoundingClientRect(); if (!zoomed && bx && (dir === 'row' ? bx.width < 640 : bx.height < 420) && !(other && leaves(tree).includes(other))) return toast('Za mało miejsca na kolejny panel. Zamknij któryś albo powiększ okno.'); zoomed = null; const vis = leaves(tree); if (!vis.length) return; const o = other || dbs.find(d => !vis.includes(d.id))?.id || create('nowa', '', true).id; if (vis.includes(o)) tree = swap(tree, o, () => null); if (!leaves(tree).includes(id)) id = leaves(tree)[0]; tree = id ? swap(tree, id, t => ({ dir, r: .5, a: t, b: { db: o } })) : { db: o }; focus = o; renderPanes(); views.get(o)?.cm.focus(); }
function closePane(id) { if (leaves(tree).length < 2) return; tree = swap(tree, id, () => null); if (focus === id) focus = leaves(tree)[0]; renderPanes(); views.get(focus)?.cm.focus(); }
function zoomPane(id) { zoomed = zoomed ? null : id; renderPanes(); views.get(focus)?.cm.focus(); }
function uniqName(n) { n = n.trim() || 'baza'; let k = 2, r = n; while (dbs.some(d => d.name.toLowerCase() === r.toLowerCase())) r = `${n}_${k++}`; return r; }
function create(name, sql, quiet, more) { const d = new Db({ name: uniqName(name), sql, ...more }); dbs.push(d); if (!quiet) show(d.id); d.schedule(true); return d; }
function remove(id) {
  const i = dbs.findIndex(d => d.id === id); if (i < 0) return; const d = dbs[i], old = tree; dbs.splice(i, 1); const vis = leaves(tree); if (vis.includes(id)) { const nx = dbs.find(x => !vis.includes(x.id)); tree = vis.length > 1 ? swap(tree, id, () => null) : nx ? { db: nx.id } : null; } if (focus === id) focus = leaves(tree)[0] || null; d.dead = true; renderPanes(); d.kill(); views.get(focus)?.cm.focus();
  toast(`Usunięto bazę ${d.name}`, 'Cofnij', () => { d.dead = false; dbs.splice(Math.min(i, dbs.length), 0, d); if (leaves(old).every(x => dbOf(x))) tree = old; else if (!tree) tree = { db: d.id }; focus = leaves(tree).includes(id) ? id : focus; renderPanes(); d.schedule(true); views.get(focus)?.cm.focus(); });
}
function rename(id) {
  const li = $(`.db[data-id="${id}"]`), d = dbOf(id); if (!li) return; const i = h('input', { class: 'ren', value: d.name, maxlength: 60, 'aria-label': 'Nazwa bazy' }); let end = false; const fin = ok => { if (end) return; end = true; editing = false; const v = i.value.trim(); if (ok && v && v !== d.name) { const o = d.name; d.name = ''; d.name = uniqName(v); d.path = null; } d.emit('name'); sideSig = ''; renderSide(); save(); };
  editing = true; i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') fin(true); if (e.key === 'Escape') fin(false); }); i.addEventListener('blur', () => fin(true)); li.querySelector('.dn').replaceWith(i); i.focus(); i.select();
}
let editing = false, sideSig = '';
function renderSide() {
  if (!ready || editing) return; const vis = leaves(tree); const data = dbs.map(d => { const er = d.errors, t = d.model.tables.length; return [d.id, d.name, er ? 'bad' : d.busy && !d.exec ? 'run' : t || d.exec?.results.length ? 'ok' : 'idle', plural(t, 'tabela', 'tabele', 'tabel') + (er ? ', ' + plural(er, 'błąd', 'błędy', 'błędów') : ''), d.id === focus, vis.includes(d.id)]; });
  const sig = JSON.stringify(data); if (sig === sideSig) return; sideSig = sig; const act = document.activeElement?.closest?.('.db')?.dataset.id;
  $('#dbs').replaceChildren(...data.map(([id, name, st, sub, cur, v], i) => h('li', { class: 'db' + (cur ? ' cur' : '') + (v ? ' vis' : ''), 'data-id': id, oncontextmenu: e => { e.preventDefault(); dbMenu(id, e.currentTarget.querySelector('.more')); } },
    h('button', { class: 'dbb', type: 'button', 'aria-current': cur ? 'true' : null, title: i < 9 ? `${name} (Ctrl+${i + 1})` : name, onclick: () => show(id), ondblclick: () => rename(id) }, h('span', { class: 'dot ' + st }), h('span', { class: 'dn' }, name), h('span', { class: 'ds' }, sub)), h('button', { class: 'b more', type: 'button', title: 'Więcej', 'aria-label': `Więcej: ${name}`, 'aria-haspopup': 'menu', onclick: e => dbMenu(id, e.currentTarget) }, icon('dots')))));
  if (act) $(`.db[data-id="${act}"] .dbb`)?.focus();
}
const dbMenu = (id, at) => { const d = dbOf(id); menu(at, [['Otwórz obok', () => splitPane(focus, 'row', id), id === focus && leaves(tree).length === 1], ['Otwórz poniżej', () => splitPane(focus, 'col', id), id === focus && leaves(tree).length === 1], ['Zmień nazwę', () => rename(id)], ['Duplikuj', () => create(d.name + '_kopia', d.sql, false, { dialect: d.dialect, pos: structuredClone(d.pos), pinned: d.pinned })], ['Usuń', () => remove(id)]]); };
const newMenu = at => menu(at, [['Pusta baza', () => create('nowa', '')], ['Z pliku .sql…', () => openInto(null)], ...Object.values(EXAMPLES).map(e => ['Przykład: ' + e.label, () => create(e.name, e.sql)])]);
function menu(at, items) {
  $('.menu')?.remove(); const close = () => { m.remove(); removeEventListener('pointerdown', out, true); removeEventListener('blur', close); }; const out = e => { if (!m.contains(e.target)) close(); };
  const m = h('div', { class: 'menu', role: 'menu' }, items.filter(i => !i[2]).map(([l, f]) => h('button', { role: 'menuitem', type: 'button', onclick: () => { close(); f(); } }, l))); document.body.append(m); const r = at.getBoundingClientRect(); m.style.left = Math.max(6, Math.min(r.left, innerWidth - m.offsetWidth - 6)) + 'px'; m.style.top = (r.bottom + m.offsetHeight + 6 > innerHeight ? Math.max(6, r.top - m.offsetHeight - 4) : r.bottom + 4) + 'px';
  m.addEventListener('keydown', e => { const b = [...m.children], i = b.indexOf(document.activeElement); if (e.key === 'Escape') { e.preventDefault(); close(); at.focus?.(); } if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); } }); addEventListener('pointerdown', out, true); addEventListener('blur', close); m.firstChild?.focus();
}
let tt; function toast(t, act, fn) { const e = $('#toast'); e.replaceChildren(h('span', {}, t), act ? h('button', { type: 'button', onclick: () => { e.hidden = true; fn(); } }, act) : ''); e.hidden = false; clearTimeout(tt); tt = setTimeout(() => e.hidden = true, act ? 8000 : 3500); }
const base = p => p.split(/[\\/]/).pop().replace(/\.(sql|txt|ddl)$/i, '');
function loadText(db, name, text, path) { text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'); if (db) { const v = views.get(db.id); db.path = path || null; v.cm.dispatch({ changes: { from: 0, to: v.cm.state.doc.length, insert: text }, selection: { anchor: 0 } }); toast(`Wczytano ${name} do bazy ${db.name}`, 'Cofnij', () => { views.get(db.id) || show(db.id); const c = views.get(db.id).cm; c.dispatch({ changes: { from: 0, to: c.state.doc.length, insert: prev } }); }); } else create(base(name), text, false, { path: path || null }); }
let prev = '';
async function openInto(db) { if (db) prev = db.sql; if (wv) { const r = await host('open'); if (r.error) toast('Nie udało się otworzyć pliku: ' + r.error); else for (const f of (db ? r.files?.slice(0, 1) : r.files) || []) loadText(db, base(f.path) + '.sql', f.text, f.path); return; } const i = h('input', { type: 'file', accept: '.sql,.txt,.ddl' }); i.onchange = async () => i.files[0] && loadText(db, i.files[0].name, await i.files[0].text()); i.click(); }
async function saveSql(db) { const p = await saveFile(db.name + '.sql', db.sql, { path: db.path }); if (p) { db.path = p; save(); toast('Zapisano: ' + p); } }

/* ---------- dokumentacja SQL ---------- */
let dsel = DOCS[0], dlist = DOCS;
function drawDoc() {
  const d = dsel, box = $('#dbody'); $('#dlist').querySelectorAll('[role=option]').forEach(e => { const on = e.dataset.n === d?.name; e.setAttribute('aria-selected', on); if (on) { e.scrollIntoView({ block: 'nearest' }); $('#dq').setAttribute('aria-activedescendant', e.id); } }); if (!d) return box.replaceChildren(h('p', { class: 'hint' }, 'Nic nie znaleziono. Spróbuj krótszego słowa, np. „klucz” albo „data”.'));
  box.replaceChildren(h('h2', {}, d.name), h('p', { class: 'dm' }, d.cat + (d.d ? `. Dostępne w: ${d.d}` : '')), h('p', { class: 'dd' }, d.desc), h('h3', {}, 'Składnia'), h('pre', {}, d.syntax), h('h3', {}, 'Przykład'), h('pre', { class: 'ex' }, d.ex), h('div', { class: 'da' }, d.x ? null : h('button', { class: 'pri', type: 'button', onclick: () => { closeDocs(); create('proba_' + d.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, ''), DEMO + '\n-- ' + d.name + '\n' + d.ex + '\n'); const v = views.get(focus); v.goto(v.db.sql.length - d.ex.length - 1, v.db.sql.length - 1); v.follow = true; } }, 'Wypróbuj w nowej bazie'), h('button', { class: 'sec', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(d.ex); toast('Skopiowano przykład'); } catch { const t = h('textarea', {}, d.ex); document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); toast('Skopiowano przykład'); } } }, 'Kopiuj przykład')), d.x ? h('p', { class: 'hint' }, 'Podgląd nie wykonuje tego polecenia, ale zadziała ono we właściwej bazie.') : ''); box.scrollTop = 0;
}
function drawList() { dlist = searchDocs($('#dq').value); const q = $('#dq').value.trim(); if (q || !dlist.includes(dsel)) dsel = dlist[0]; let cat = ''; $('#dcount').textContent = plural(dlist.length, 'hasło', 'hasła', 'haseł'); $('#dlist').replaceChildren(...dlist.flatMap((d, i) => { const o = []; if (!q && d.cat !== cat) { cat = d.cat; o.push(h('div', { class: 'dc', role: 'presentation' }, cat)); } o.push(h('div', { role: 'option', id: 'do' + i, 'data-n': d.name, onclick: () => { dsel = d; drawDoc(); } }, d.name)); return o; })); drawDoc(); }
function openDocs(d) { $('#docs').hidden = false; $('#dq').value = ''; if (d) dsel = d; drawList(); $('#dq').focus(); $('#docb').setAttribute('aria-expanded', 'true'); }
function closeDocs() { if ($('#docs').hidden) return; $('#docs').hidden = true; $('#docb').setAttribute('aria-expanded', 'false'); views.get(focus)?.cm.focus(); }
function toggleDocs() { if (!$('#docs').hidden) return closeDocs(); const cm = views.get(focus)?.cm; openDocs(cm?.hasFocus ? wordAt(cm.state, cm.state.selection.main.head)?.doc : null); }

/* ---------- klawiatura: prefiks Ctrl+B jak w herdr ---------- */
const cyc = n => { const i = dbs.findIndex(d => d.id === focus); if (dbs.length) show(dbs[(i + n + dbs.length) % dbs.length].id); };
const near = (dx, dy) => { const c = views.get(focus)?.el.getBoundingClientRect(); if (!c) return; let b = null, bd = 1e9; for (const [k, v] of views) { if (k === focus || !v.el.isConnected) continue; const r = v.el.getBoundingClientRect(); const ok = dx > 0 ? r.left >= c.right - 2 : dx < 0 ? r.right <= c.left + 2 : dy > 0 ? r.top >= c.bottom - 2 : r.bottom <= c.top + 2; const d = Math.hypot(r.left + r.width / 2 - c.left - c.width / 2, r.top + r.height / 2 - c.top - c.height / 2); if (ok && d < bd) { bd = d; b = k; } } if (b) show(b); };
const PRE = [['c', 'nowa baza', () => create('nowa', '')], ['v', 'podziel w prawo', () => splitPane(focus, 'row')], ['-', 'podziel w dół', () => splitPane(focus, 'col')], ['x', 'zamknij panel', () => closePane(focus)], ['z', 'powiększ panel', () => zoomPane(focus)], ['n', 'następna baza', () => cyc(1)], ['p', 'poprzednia baza', () => cyc(-1)], ['h j k l', 'przejdź do panelu obok'], ['1–9', 'baza o tym numerze'], ['T', 'zmień nazwę', () => { if (!opts.side) { opts.side = true; applyOpts(); } rename(focus); }], ['D', 'usuń bazę', () => remove(focus)], ['F1', 'dokumentacja SQL'], ['b', 'panel boczny', () => { opts.side = !opts.side; applyOpts(); }]];
let pre = false; const setPre = v => { pre = v; $('#keys').hidden = !v; };
addEventListener('keydown', e => {
  if (editing) return;
  if (pre) { if (['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); setPre(false); const k = e.key; if (/^[1-9]$/.test(k)) return show(dbs[k - 1]?.id); const mv = { h: [-1, 0], ArrowLeft: [-1, 0], l: [1, 0], ArrowRight: [1, 0], j: [0, 1], ArrowDown: [0, 1], k: [0, -1], ArrowUp: [0, -1] }[k]; if (mv) return near(...mv); PRE.find(p => p[0] === k && p[2])?.[2](); return; }
  if (e.key === 'F1') { e.preventDefault(); return toggleDocs(); } if (e.key === 'Escape' && !$('#docs').hidden) { e.preventDefault(); e.stopPropagation(); return closeDocs(); }
  if (!e.ctrlKey || e.altKey || e.metaKey) return; const k = e.key.toLowerCase(); let f = null; if (k === 'b' && !e.shiftKey) f = () => { closeDocs(); setPre(true); }; else if (k === 's') f = () => dbOf(focus) && saveSql(dbOf(focus)); else if (k === 'o') f = () => openInto(null); else if (k === 't' || k === 'n') f = () => create('nowa', ''); else if (k === 'tab') f = () => cyc(e.shiftKey ? -1 : 1); else if (/^[1-9]$/.test(k)) f = () => show(dbs[k - 1]?.id); if (f) { e.preventDefault(); e.stopPropagation(); f(); }
}, true);
addEventListener('pointerdown', () => pre && setPre(false), true);
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); }); addEventListener('drop', async e => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); e.stopPropagation(); for (const f of e.dataTransfer.files) /\.(sql|ddl|txt)$/i.test(f.name) ? loadText(null, f.name, await f.text()) : toast(`${f.name}: obsługiwane są pliki .sql, .ddl i .txt`); }, true);

(async () => {
  $('#keys').append(...PRE.map(([k, l]) => h('span', {}, h('kbd', {}, k), l))); $('#new').addEventListener('click', e => newMenu(e.currentTarget)); $('#docb').addEventListener('click', toggleDocs); $('#dx').addEventListener('click', closeDocs); $('#dq').addEventListener('input', drawList);
  $('#dq').addEventListener('keydown', e => { const i = dlist.indexOf(dsel), n = { ArrowDown: i + 1, ArrowUp: i - 1, PageDown: i + 10, PageUp: i - 10 }[e.key]; if (n !== undefined && dlist.length) { e.preventDefault(); dsel = dlist[Math.max(0, Math.min(dlist.length - 1, n))]; drawDoc(); } }); addEventListener('pointerdown', e => { if (!$('#docs').hidden && !e.target.closest('#docs, #docb, #toast')) closeDocs(); });
  $('#hide').addEventListener('click', () => { opts.side = false; applyOpts(); }); $('#show').addEventListener('click', () => { opts.side = true; applyOpts(); });
  const s = await loadState(); await document.fonts?.load('14px "IBM Plex Mono"').catch(() => { });
  if (s?.dbs) { Object.assign(opts, s.opts); dbs = s.dbs.map(d => new Db(d)); const ids = new Set(dbs.map(d => d.id)); tree = s.tree; for (const l of leaves(tree)) if (!ids.has(l)) tree = swap(tree, l, () => null); if (!tree && dbs[0]) tree = { db: dbs[0].id }; focus = leaves(tree).includes(s.focus) ? s.focus : leaves(tree)[0]; }
  else { dbs = ['sklep', 'biblioteka'].map(k => new Db({ name: EXAMPLES[k].name, sql: EXAMPLES[k].sql })); focus = dbs[0].id; tree = { db: focus }; }
  ready = true; renderPanes(); applyOpts(); for (const d of dbs) if (!views.has(d.id)) d.schedule(true); document.body.classList.add('ready');
})();
window.__relacja = { dbs: () => dbs, views, get tree() { return tree; } };
