// Wykonywanie skompilowanych operacji w SQLite (sql.js). Działa w Web Workerze i w testach Node.
import { suggest } from './parser.js';
const MAX_ROWS = 200, MAX_RESULTS = 40, COUNT_CAP = 100000;
const q = n => '"' + String(n).replace(/"/g, '""') + '"';
const p2 = n => String(n).padStart(2, '0');
const fmt = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
const parseD = v => { if (v == null) return null; const m = /^(\d{4})-(\d\d?)-(\d\d?)(?:[ T](\d\d?):(\d\d?)(?::(\d\d?))?)?/.exec(String(v)); return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0))) : null; };
const ufmt = (d, full) => { const s = d.toISOString(); return full ? s.slice(0, 19).replace('T', ' ') : s.slice(0, 10); };
function add(v, n, unit, sign = 1) {
  const d = parseD(v); if (!d || n == null) return null; n = Math.trunc(Number(n)) * sign;
  const mon = { month: 1, quarter: 3, year: 12 }[unit];
  if (mon) { const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n * mon); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); }
  else d.setTime(d.getTime() + n * ({ day: 864e5, week: 6048e5, hour: 36e5, minute: 6e4, second: 1e3 }[unit] || 0));
  return ufmt(d, /[ T]\d/.test(String(v)) || /hour|minute|second/.test(unit));
}
const part = (u, v) => { const d = parseD(v); if (!d) return null; switch (String(u).toLowerCase()) { case 'year': return d.getUTCFullYear(); case 'quarter': return Math.floor(d.getUTCMonth() / 3) + 1; case 'month': return d.getUTCMonth() + 1; case 'day': return d.getUTCDate(); case 'hour': return d.getUTCHours(); case 'minute': return d.getUTCMinutes(); case 'second': return d.getUTCSeconds(); case 'week': { const a = new Date(d); a.setUTCDate(a.getUTCDate() + 4 - (a.getUTCDay() || 7)); return Math.ceil(((a - Date.UTC(a.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7); } } return null; };
const rnd = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));

function register(db) {
  const f = (n, fn) => db.create_function(n, fn);
  const now = () => fmt(new Date());
  f('now', () => now()); f('utcnow', () => ufmt(new Date(), true)); f('fn_curdate', () => now().slice(0, 10)); f('fn_curtime', () => now().slice(11)); f('fn_uuid', () => rnd());
  f('fn_left', (s, n) => s == null ? null : String(s).slice(0, Math.max(0, n))); f('fn_right', (s, n) => s == null ? null : n > 0 ? String(s).slice(-n) : '');
  f('fn_rand', () => Math.random()); f('fn_charindex', (a, b) => a == null || b == null ? null : String(b).toLowerCase().indexOf(String(a).toLowerCase()) + 1);
  for (const [n, u] of [['year', 'year'], ['month', 'month'], ['day', 'day'], ['dayofmonth', 'day'], ['hour', 'hour'], ['minute', 'minute'], ['second', 'second'], ['quarter', 'quarter'], ['week', 'week']]) f(n, v => part(u, v));
  f('datepart', (u, v) => part(u, v)); f('fn_extract', (u, v) => part(u, v));
  const diff = (u, a, b) => { const x = parseD(a), y = parseD(b); if (!x || !y) return null; if (u === 'year') return y.getUTCFullYear() - x.getUTCFullYear(); if (u === 'month') return (y.getUTCFullYear() - x.getUTCFullYear()) * 12 + y.getUTCMonth() - x.getUTCMonth(); if (u === 'quarter') return Math.trunc(diff('month', a, b) / 3); const ms = { day: 864e5, week: 6048e5, hour: 36e5, minute: 6e4, second: 1e3 }[u] || 864e5; return u === 'day' ? Math.floor(y / ms) - Math.floor(x / ms) : Math.trunc((y - x) / ms); };
  f('fn_datediff', (a, b) => diff('day', b, a)); f('fn_datediff', (u, a, b) => diff(u, a, b)); f('timestampdiff', (u, a, b) => diff(u, a, b));
  f('fn_dateadd', (u, n, v) => add(v, n, u));
  const iv = sg => (v, s) => { const m = /^\s*(-?\d+)\s*(\w+)?$/.exec(String(s)); return m ? add(v, m[1], (m[2] || 'day').toLowerCase().replace(/s$/, ''), sg) : null; };
  f('date_add', iv(1)); f('date_sub', iv(-1)); f('adddate', iv(1)); f('subdate', iv(-1));
  const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  f('monthname', v => parseD(v) ? NAMES[parseD(v).getUTCMonth()] : null); f('dayname', v => parseD(v) ? DN[parseD(v).getUTCDay()] : null); f('dayofweek', v => parseD(v) ? parseD(v).getUTCDay() + 1 : null);
  f('date_format', (v, s) => { const d = parseD(v); return d && s != null ? String(s).replace(/%([a-zA-Z%])/g, (_, c) => ({ Y: d.getUTCFullYear(), y: p2(d.getUTCFullYear() % 100), m: p2(d.getUTCMonth() + 1), c: d.getUTCMonth() + 1, d: p2(d.getUTCDate()), e: d.getUTCDate(), H: p2(d.getUTCHours()), i: p2(d.getUTCMinutes()), s: p2(d.getUTCSeconds()), S: p2(d.getUTCSeconds()), M: NAMES[d.getUTCMonth()], b: NAMES[d.getUTCMonth()].slice(0, 3), W: DN[d.getUTCDay()], a: DN[d.getUTCDay()].slice(0, 3), '%': '%', T: ufmt(d, true).slice(11) })[c] ?? c) : null; });
  f('to_char', (v, s) => { const d = parseD(v); return d && s != null ? String(s).replace(/YYYY|MM|DD|HH24|MI|SS/g, c => ({ YYYY: d.getUTCFullYear(), MM: p2(d.getUTCMonth() + 1), DD: p2(d.getUTCDate()), HH24: p2(d.getUTCHours()), MI: p2(d.getUTCMinutes()), SS: p2(d.getUTCSeconds()) })[c]) : v == null ? null : String(v); });
  f('to_date', (v) => v); f('to_date', (v, s) => { if (v == null || s == null) return v; const o = {}; let p = 0; const V = String(v); for (const m of String(s).toUpperCase().matchAll(/YYYY|MM|DD|HH24|MI|SS|[^A-Z0-9]+/g)) { if (/[A-Z]/.test(m[0])) { const n = m[0] === 'YYYY' ? 4 : 2; o[m[0]] = V.slice(p, p + n).padStart(n, '0'); p += n; } else p += m[0].length; } return o.YYYY && o.MM && o.DD ? `${o.YYYY}-${o.MM}-${o.DD}` + (o.HH24 ? ` ${o.HH24}:${o.MI || '00'}:${o.SS || '00'}` : '') : v; });
  f('fn_upper', s => s == null ? null : String(s).toUpperCase()); f('fn_lower', s => s == null ? null : String(s).toLowerCase());
  f('trunc', v => v == null ? null : typeof v === 'number' ? Math.trunc(v) : parseD(v) ? String(v).slice(0, 10) : null); f('nvl2', (a, b, c) => a == null ? c : b);
  for (let n = 3; n <= 15; n++) { const g = (...a) => { let i = 1; for (; i + 1 < a.length; i += 2) if (a[0] === a[i]) return a[i + 1]; return i < a.length ? a[i] : null; }; Object.defineProperty(g, 'length', { value: n }); f('decode', g); }
  f('last_day', v => { const d = parseD(v); return d ? ufmt(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))) : null; });
  f('fn_trunc_to', (u, v) => { const d = parseD(v); if (!d) return null; const s = ufmt(d, true); switch (String(u).toLowerCase()) { case 'year': return s.slice(0, 4) + '-01-01 00:00:00'; case 'quarter': return `${s.slice(0, 4)}-${p2(Math.floor(d.getUTCMonth() / 3) * 3 + 1)}-01 00:00:00`; case 'month': return s.slice(0, 7) + '-01 00:00:00'; case 'week': return ufmt(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - (d.getUTCDay() + 6) % 7)), true); case 'day': return s.slice(0, 10) + ' 00:00:00'; case 'hour': return s.slice(0, 13) + ':00:00'; case 'minute': return s.slice(0, 16) + ':00'; } return s; });
  f('fn_dop', (o, a, b) => { // data ± dni / okres, data − data
    if (a == null || b == null) return null; const sg = o === '-' ? -1 : 1; if (typeof a === 'number' && typeof b === 'number') return a + sg * b; const x = parseD(a), y = typeof b === 'string' ? parseD(b) : null;
    if (x && y) { const r = (x - y) / 864e5; return Number.isInteger(r) ? r : Math.round(r * 1e5) / 1e5; } if (x && typeof b === 'number') return Number.isInteger(b) ? add(a, b, 'day', sg) : add(ufmt(x, true), Math.round(b * 86400), 'second', sg); if (y && typeof a === 'number' && sg > 0) return add(b, a, 'day');
    if (x) { let r = String(a), ok = false; for (const m of String(b).matchAll(/(-?\d+)\s*([a-z]+)/gi)) { r = add(r, m[1], m[2].toLowerCase().replace(/s$/, '').replace(/^mon$/, 'month').replace(/^min$/, 'minute'), sg); ok = true; } return ok ? r : null; } return Number(a) + sg * Number(b);
  });
  const agg = (n, fin) => db.create_aggregate(n, { init: () => ({ n: 0, m: 0, s: 0 }), step: (t, v) => { if (v == null) return t; const k = t.n + 1, d = v - t.m, m = t.m + d / k; return { n: k, m, s: t.s + d * (v - m) }; }, finalize: fin });
  agg('stddev', t => t.n > 1 ? Math.sqrt(t.s / (t.n - 1)) : null); agg('variance', t => t.n > 1 ? t.s / (t.n - 1) : null); agg('stddev_pop', t => t.n ? Math.sqrt(t.s / t.n) : null);
 f('reverse', s => s == null ? null : [...String(s)].reverse().join('')); f('repeat', (s, n) => s == null ? null : String(s).repeat(Math.max(0, Math.min(n, 1e5))));
  f('lpad', (s, n, p) => s == null ? null : String(s).length >= n ? String(s).slice(0, n) : String(s).padStart(n, p ?? ' ')); f('rpad', (s, n, p) => s == null ? null : String(s).length >= n ? String(s).slice(0, n) : String(s).padEnd(n, p ?? ' '));
  f('regexp', (p, s) => { try { return s != null && (/^\(\?i\)/.test(p) ? new RegExp(p.slice(4), 'i') : new RegExp(p)).test(s) ? 1 : 0; } catch { return 0; } });
  f('fn_format', (v) => v == null ? null : String(v));
}

function explain(msg, db) {
  const names = sql => { try { return db.exec(sql)[0]?.values.map(r => r[0]) || []; } catch { return []; } };
  const did = (w, l) => { const s = suggest(w, l); return s ? `. Czy chodziło o ${s}?` : ''; };
  let m;
  if (/interrupted/.test(msg)) return ['Przerwano'];
  if (m = /^near "([\s\S]*)": syntax error/.exec(msg)) return [`Błąd składni przy „${m[1]}”`, m[1], true];
  if (/incomplete input/.test(msg)) return ['Niedokończone polecenie', null, false, true];
  if (m = /^no such table: (?:main\.|temp\.)?(.+)/.exec(msg)) return [`Nie ma tabeli ${m[1]}` + did(m[1], names("SELECT name FROM sqlite_master WHERE type IN ('table','view')")), m[1]];
  if (m = /^no such column: (.+?)(?: - .*)?$/.exec(msg)) { const c = m[1].replace(/"/g, ''); const l = c.split('.').pop(); return [`Nie ma kolumny ${c}` + did(l, names("SELECT DISTINCT p.name FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type IN ('table','view')")), l]; }
  if (m = /^table (.+) has no column named (.+)/.exec(msg)) return [`Tabela ${m[1]} nie ma kolumny ${m[2]}` + did(m[2], names(`SELECT name FROM pragma_table_info('${m[1].replace(/'/g, "''")}')`)), m[2]];
  if (m = /^no such function: (.+)/.exec(msg)) return [`Funkcja ${m[1]} nie jest dostępna w podglądzie`, m[1]];
  if (m = /^ambiguous column name: (.+)/.exec(msg)) return [`Niejednoznaczna kolumna ${m[1]}: dodaj nazwę lub alias tabeli`, m[1].split('.').pop()];
  if (m = /^UNIQUE constraint failed: (.+)/.exec(msg)) return [`Powtórzona wartość w ${m[1]} (klucz główny lub UNIQUE)`];
  if (m = /^NOT NULL constraint failed: (.+)/.exec(msg)) return [`${m[1]} nie może być NULL`];
  if (m = /^CHECK constraint failed: (typ|len|enum)\|(.+?)\|([\s\S]+)/.exec(msg)) return [m[1] === 'len' ? `Za długi tekst: kolumna ${m[2]} mieści ${m[3]} zn.` : m[1] === 'enum' ? `Kolumna ${m[2]} przyjmuje tylko: ${m[3]}` : `Wartość nie pasuje do typu kolumny ${m[2]} (${m[3]})`];
  if (m = /^CHECK constraint failed: (.+)/.exec(msg)) return [`Niespełniony warunek CHECK: ${m[1]}`];
  if (/^FOREIGN KEY constraint failed/.test(msg)) return ['Naruszony klucz obcy: brak pasującego wiersza w tabeli nadrzędnej', null, false, false, true];
  if (m = /^table (.+) has (\d+) columns but (\d+) values were supplied/.exec(msg)) return [`Tabela ${m[1]} ma ${m[2]} kol., a podano wartości: ${m[3]}`, 'VALUES'];
  if (m = /^(\d+) values for (\d+) columns/.exec(msg)) return [`Podano wartości: ${m[1]}, a kolumn jest ${m[2]}`, 'VALUES'];
  if (/^all VALUES must have the same number of terms/.test(msg)) return ['Wiersze w VALUES mają różną liczbę wartości', 'VALUES'];
  if (m = /^misuse of aggregate(?: function|):? (.+)/.exec(msg)) return [`Funkcja agregująca ${m[1]} w niedozwolonym miejscu (użyj HAVING zamiast WHERE)`, m[1].replace(/\(\)$/, '')];
  if (/^datatype mismatch/.test(msg)) return ['Niezgodny typ danych'];
  if (m = /^wrong number of arguments to function (.+?)\(?\)?$/.exec(msg)) return [`Zła liczba argumentów funkcji ${m[1]}`, m[1]];
  if (/SELECTs to the left and right/.test(msg)) return ['Zapytania połączone UNION/EXCEPT/INTERSECT mają różną liczbę kolumn'];
  if (m = /cannot modify (.+) because it is a view/.exec(msg)) return [`${m[1]} to widok, nie można go zmieniać`, m[1]];
  if (/cannot start a transaction within/.test(msg)) return ['Transakcja jest już otwarta'];
  if (/no transaction is active/.test(msg)) return ['Brak otwartej transakcji'];
  if (/already exists/.test(msg)) return [msg.replace(/^(table|view|index|trigger) (.+) already exists.*/, '$2 już istnieje')];
  return [msg];
}

function locate(db, op, tok, syntax, atEnd) {
  const back = pos => { if (!op.map?.length) return null; let r = op.map[0][1]; for (const [a, b] of op.map) { if (a > pos) break; r = b; } return r; };
  if (atEnd) return { s: Math.max(op.s, op.e - 1), e: op.e };
  if (!tok || !op.map) return { s: op.s, e: op.e, whole: true };
  const esc = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); const re = new RegExp((/^\w/.test(tok) ? '(?<![\\p{L}\\p{N}_])' : '') + esc + (/\w$/.test(tok) ? '(?![\\p{L}\\p{N}_])' : ''), 'giu');
  const strs = [...op.sql.matchAll(/'(?:[^']|'')*'/g)].map(x => [x.index, x.index + x[0].length]); let m, first = null, n = 0;
  while ((m = re.exec(op.sql)) && n++ < 60) {
    if (strs.some(([a, b]) => m.index > a && m.index < b)) continue; if (first === null) first = m.index;
    if (!syntax) break;
    // pierwsze wystąpienie, przy którym obcięty tekst daje ten sam błąd
    try { db.prepare(op.sql.slice(0, m.index + m[0].length)).free(); } catch (e) { if (e.message.startsWith(`near "${m[0]}"`)) { first = m.index; break; } }
  }
  if (first === null) return { s: op.s, e: op.e, whole: true };
  const s = back(first); return { s, e: Math.min(op.e, s + tok.length) };
}

export class Engine {
  constructor(SQL) { this.SQL = SQL; this.db = null; }
  fresh() { this.db?.close(); this.db = new this.SQL.Database(); register(this.db); this.db.run('PRAGMA foreign_keys=ON'); this.db.run('PRAGMA legacy_alter_table=ON'); }
  scalar(s) { const r = this.db.exec(s); return r[0]?.values[0]?.[0]; }
  query(op) {
    const st = this.db.prepare(op.sql); const rows = []; let total = 0, capped = false;
    try {
      const cols = st.getColumnNames(); 
      while (st.step()) { if (rows.length < MAX_ROWS) rows.push(st.get().map(v => v instanceof Uint8Array ? `x'${[...v.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('')}${v.length > 16 ? '…' : ''}'` : v)); if (++total >= COUNT_CAP) { capped = true; break; } }
      return { cols: st.getColumnNames().length ? st.getColumnNames() : cols, rows, total, capped };
    } finally { st.free(); }
  }
  rebuild(op) {
    // zmiana nazw natywnie: SQLite poprawi wtedy widoki, wyzwalacze i klucze obce innych tabel
    this.db.run('PRAGMA legacy_alter_table=OFF');
    try {
      if (op.table !== op.newName) { this.db.run(`ALTER TABLE ${q(op.table)} RENAME TO ${q(op.newName)}`); op = { ...op, table: op.newName }; }
      op = { ...op, pairs: op.pairs.map(p => { if (p[0] === p[1]) return p; try { this.db.run(`ALTER TABLE ${q(op.table)} RENAME COLUMN ${q(p[1])} TO ${q(p[0])}`); return [p[0], p[0]]; } catch { return p; } }) };
    } finally { this.db.run('PRAGMA legacy_alter_table=ON'); }
    const db = this.db, tx = this.inTx; if (tx) db.run('COMMIT');
    const trg = db.exec(`SELECT sql FROM sqlite_master WHERE type='trigger' AND tbl_name=${"'" + op.table.replace(/'/g, "''") + "'"} COLLATE NOCASE AND substr(name, 1, 7) <> '__auto_'`)[0]?.values.map(r => r[0]) || [];
    const fk = this.scalar('PRAGMA foreign_keys'); db.run('PRAGMA foreign_keys=OFF');
    try {
      db.run('BEGIN'); db.run(op.create);
      if (op.pairs.length) db.run(`INSERT INTO ${q(op.tmp)} (${op.pairs.map(p => q(p[0])).join(', ')}) SELECT ${op.pairs.map(p => q(p[1])).join(', ')} FROM ${q(op.table)}`);
      db.run(`DROP TABLE ${q(op.table)}`); db.run(`ALTER TABLE ${q(op.tmp)} RENAME TO ${q(op.newName)}`);
      for (const s of op.after || []) db.run(s); db.run('COMMIT');
      if (op.newName === op.table) for (const s of trg) try { db.run(s); } catch { }
      const bad = db.exec(`PRAGMA foreign_key_check(${q(op.newName)})`)[0]?.values;
      if (bad) return `Istniejące dane w ${op.newName} naruszają klucz obcy do ${bad[0][2]} (wierszy: ${bad.length})`;
    } catch (e) { try { db.run('ROLLBACK'); } catch { } throw e; }
    finally { if (fk) db.run('PRAGMA foreign_keys=ON'); if (tx) db.run('BEGIN'); }
  }
  fkDetail(op) {
    const db = this.db; if (this.inTx) return null;
    try {
      db.run('PRAGMA foreign_keys=OFF'); db.run('BEGIN'); db.run(op.sql); const r = db.exec('PRAGMA foreign_key_check')[0]?.values; db.run('ROLLBACK');
      if (r?.length) return `Naruszony klucz obcy: wiersz w ${r[0][0]} wskazuje na nieistniejący wiersz w ${r[0][2]}`;
    } catch { try { db.run('ROLLBACK'); } catch { } } finally { db.run('PRAGMA foreign_keys=ON'); } return null;
  }
  runOps(ops, onStep) {
    const diags = [], results = [], inspect = {}; let changes = 0, ok = 0; const db = this.db;
    for (const op of ops) {
      if (onStep && (op.kind === 'query' || /\bSELECT\b/i.test(op.sql || ''))) onStep(op, results.at(-1));
      if (op.kind === 'tx' && !this.inTx && /^(COMMIT|ROLLBACK)$/.test(op.sql)) { ok++; continue; }
      try {
        if (op.kind === 'query') { const r = this.query(op); results.push({ s: op.s, e: op.e, label: op.label, ...r }); if (results.length > MAX_RESULTS) results.shift(); }
        else if (op.kind === 'rebuild') { const w = this.rebuild(op); if (w) diags.push({ s: op.s, e: op.e, sev: 'error', msg: w }); }
        else {
          for (const s of op.pre || []) db.run(s);
          if (op.kind === 'dml' && /\bRETURNING\b/i.test(op.sql)) { const r = this.query(op); results.push({ s: op.s, e: op.e, label: op.label, ...r }); changes += db.getRowsModified(); }
          else { db.run(op.sql); if (op.kind === 'dml') changes += db.getRowsModified(); }
          if (op.sql === 'BEGIN') this.inTx = true; if (op.kind === 'tx' && /^(COMMIT|ROLLBACK)$/.test(op.sql)) this.inTx = false;
          for (const s of op.after || []) db.run(s);
        }
        if (op.inspect) { const st = db.exec(`SELECT name, type FROM pragma_table_info('${op.inspect.replace(/'/g, "''")}')`)[0]; inspect[op.inspect.toLowerCase()] = (st?.values || []).map(([name, type]) => ({ name, type })); }
        ok++;
      } catch (e) {
        const msg = String(e.message || e);
        if (op.kind === 'trigger') { diags.push({ s: op.s, e: op.e, sev: 'info', whole: true, msg: 'Wyzwalacz pominięty: ta składnia nie działa w podglądzie' }); continue; }
        const un = /syntax error|is not a function|incomplete input/.test(msg) && /\b(CROSS APPLY|OUTER APPLY|LATERAL|DISTINCT ON|ARRAY ?\[|(?:ANY|SOME|ALL) ?\((?= ?(?:SELECT|ARRAY))|PERCENT|OUTPUT|PIVOT|GROUPING SETS|ROLLUP|CUBE|MATCH_RECOGNIZE|CONNECT BY)/i.exec(op.sql);
        if (un) { diags.push({ s: op.s, e: op.e, sev: 'info', whole: true, msg: `Pominięte: ${un[1].replace(/\s*[\[(]$/, '').toUpperCase()} nie działa w podglądzie, ale może być poprawne w Twojej bazie` }); continue; }
        const [text, tok, syn, end, fk] = explain(msg, db);
        const at = locate(db, op, tok, syn, end);
        diags.push({ ...at, sev: 'error', msg: (fk && op.kind === 'dml' && this.fkDetail(op)) || (/__nowa_/.test(text) ? text.replace(/__nowa_/g, '') : text) });
      }
    }
    return { diags, results, inspect, changes, ok };
  }
  counts(tables) { const o = {}; for (const t of tables) try { o[t.toLowerCase()] = this.scalar(`SELECT count(*) FROM ${q(t)}`); } catch { } return o; }
  compile(ops, tables, onStep) {
    const t0 = performance.now(); this.fresh(); this.inTx = false;
    const r = this.runOps(ops, onStep); if (this.inTx) { try { this.db.run('COMMIT'); } catch { } this.inTx = false; }
    return { ...r, counts: this.counts(tables), ms: performance.now() - t0 };
  }
  adhoc(ops) { const t0 = performance.now(); if (!this.db) this.fresh(); return { ...this.runOps(ops), ms: performance.now() - t0 }; }
  export() { const b = this.db.export(); register(this.db); this.db.run('PRAGMA foreign_keys=ON'); this.db.run('PRAGMA legacy_alter_table=ON'); return b; }
}
