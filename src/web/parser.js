// Tolerancyjny parser SQL (MySQL / PostgreSQL / T-SQL / Oracle / SQLite).
// Wynik: model schematu do diagramu, diagnostyka i lista operacji dla silnika SQLite.

const WORD = /[\p{L}_#@$]/u, WORDC = /[\p{L}\p{N}_$#@]/u;

export function detectDialect(src) {
  const s = src.replace(/--[^\n]*/g, '').replace(/'(?:[^'\n]|'')*'/g, "''");
  if (/`|\/\*!\d|\bAUTO_INCREMENT\b|\bENGINE\s*=|^\s*DELIMITER\b/im.test(s)) return 'mysql';
  if (/\bIDENTITY\s*\(|\bNVARCHAR\b|^\s*GO\s*$|\[dbo\]|\bdbo\.|\bGETDATE\s*\(|\bSELECT\s+TOP\b/im.test(s)) return 'mssql';
  if (/\bVARCHAR2\b|\bNUMBER\s*\(|\bNUMBER\s+(GENERATED|PRIMARY|NOT)\b|\bFROM\s+DUAL\b/i.test(s)) return 'oracle';
  if (/\b(BIG|SMALL)?SERIAL\b|::|\bAS\s+IDENTITY\b|\$\$|\bJSONB\b|\bTIMESTAMPTZ\b|\bplpgsql\b|\bFROM\s+stdin\b/i.test(s)) return 'postgres';
  if (/\bAUTOINCREMENT\b|\bPRAGMA\b|\bWITHOUT\s+ROWID\b/i.test(s)) return 'sqlite';
  return 'sql';
}
export const DIALECT_NAMES = { mysql: 'MySQL', mssql: 'T-SQL', postgres: 'PostgreSQL', oracle: 'Oracle', sqlite: 'SQLite', sql: 'SQL' };

export function tokenize(src, dialect = 'sql') {
  const toks = [], comments = [], errors = [];
  const n = src.length;
  let i = 0, delim = null, lineStart = true, cond = false, sf = 0;
  const push = (t, s, e, v) => { toks.push({ t, s, e, v, u: t === 'id' ? v.toUpperCase() : v, ls: lineStart, nb: !!delim }); lineStart = false; };
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '\n') { lineStart = true; i++; continue; }
    if (/\s/.test(c) || c === '\uFEFF') { i++; continue; }
    if (delim && src.startsWith(delim, i)) { push('delim', i, i + delim.length, delim); i += delim.length; continue; }
    if ((c === '-' && d === '-') || (c === '#' && (dialect === 'mysql' ? true : lineStart && /[\s#]/.test(d || ' ')))) {
      let e = src.indexOf('\n', i); if (e < 0) e = n;
      comments.push({ s: i, e, text: src.slice(i, e).replace(/^(-{2,}|#+)\s?/, '').trim(), own: lineStart });
      i = e; continue;
    }
    if (c === '/' && d === '*' && src[i + 2] === '!' && dialect === 'mysql') { i += 3; while (/\d/.test(src[i])) i++; cond = true; continue; }
    if (cond && c === '*' && d === '/') { cond = false; i += 2; continue; }
    if (c === '/' && d === '*') {
      let e = src.indexOf('*/', i + 2);
      if (e < 0) { errors.push({ s: i, e: Math.min(n, i + 2), msg: 'Niezamknięty komentarz: brakuje */' }); e = n; } else e += 2;
      comments.push({ s: i, e, text: src.slice(i + 2, e).replace(/\*\/$/, '').replace(/^\s*\*+ ?/gm, '').trim(), own: lineStart, block: true });
      i = e; continue;
    }
    const strAt = c === "'" ? i : (d === "'" && /[NnEeXxBb]/.test(c)) ? i + 1 : -1;
    if (strAt >= 0) {
      const esc = dialect === 'mysql' || /[Ee]/.test(c);
      let j = strAt + 1, v = '', closed = false;
      while (j < n) {
        if (esc && src[j] === '\\' && j + 1 < n) { const x = src[j + 1]; v += ({ n: '\n', t: '\t', r: '\r', 0: '\0' })[x] ?? x; j += 2; continue; }
        if (src[j] === "'") { if (src[j + 1] === "'") { v += "'"; j += 2; continue; } closed = true; j++; break; }
        v += src[j++];
      }
      if (!closed) {
        // odzyskiwanie: utnij napis na końcu wiersza, żeby nie „zjeść” reszty skryptu
        let e = src.indexOf('\n', i); if (e < 0) e = n;
        errors.push({ s: i, e, msg: "Niezamknięty napis: brakuje znaku '" });
        push('str', i, e, src.slice(strAt + 1, e)); i = e; continue;
      }
      push('str', i, j, v);
      if (/[Xx]/.test(c)) toks[toks.length - 1].hex = true;
      i = j; continue;
    }
    if (!delim && c === '$') {
      const m = /^\$([\p{L}_][\p{L}\p{N}_]*)?\$/u.exec(src.slice(i, i + 64));
      if (m) {
        let e = src.indexOf(m[0], i + m[0].length);
        if (e < 0) { errors.push({ s: i, e: i + m[0].length, msg: `Niezamknięty blok ${m[0]}` }); e = n; push('str', i, e, src.slice(i + m[0].length)); }
        else { push('str', i, e + m[0].length, src.slice(i + m[0].length, e)); e += m[0].length; }
        i = e; continue;
      }
    }
    if (c === '"' || c === '`' || (c === '[' && /[\p{L}_#@]/u.test(d || ''))) {
      const q = c === '[' ? ']' : c;
      let j = i + 1, v = '', closed = false;
      while (j < n && src[j] !== '\n') { if (src[j] === q) { if (src[j + 1] === q) { v += q; j += 2; continue; } closed = true; j++; break; } v += src[j++]; }
      if (!closed) errors.push({ s: i, e: j, msg: `Niezamknięta nazwa: brakuje znaku ${q}` });
      push('qid', i, j, v); toks[toks.length - 1].q = c; toks[toks.length - 1].u = v.toUpperCase(); i = j; continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(d || ''))) {
      const m = /^(0[xX][0-9a-fA-F]+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)/.exec(src.slice(i, i + 80));
      push('num', i, i + m[0].length, m[0]); i += m[0].length; continue;
    }
    if (WORD.test(c)) {
      let j = i + 1; while (j < n && WORDC.test(src[j])) j++;
      const w = src.slice(i, j);
      if (lineStart && /^delimiter$/i.test(w)) {
        let e = src.indexOf('\n', j); if (e < 0) e = n;
        const x = src.slice(j, e).trim();
        delim = !x || x === ';' ? null : x;
        lineStart = true; i = e; continue;
      }
      push('id', i, j, w); i = j; continue;
    }
    const two = src.slice(i, i + 2);
    const op = src.slice(i, i + 3) === '->>' ? '->>' : ['<=', '>=', '<>', '!=', '||', '::', '->', ':='].includes(two) ? two : c;
    push('op', i, i + op.length, op); i += op.length;
    if (op === ';') { // COPY … FROM stdin; dane do wiersza \\.
      if (toks[sf]?.u === 'COPY' && toks.slice(sf).some((t, k, a) => t.u === 'STDIN' && a[k - 1]?.u === 'FROM')) { const nl = src.indexOf('\n', i), z = /^\\\.[ \t\r]*$/m, m = nl >= 0 && z.exec(src.slice(nl + 1)); if (nl >= 0) { toks[toks.length - 1].copy = src.slice(nl + 1, m ? nl + 1 + m.index : n); i = m ? nl + 1 + m.index + m[0].length : n; lineStart = true; } }
      sf = toks.length;
    }
  }
  return { toks, comments, errors };
}

const isName = t => t && (t.t === 'id' || t.t === 'qid');
const STARTERS = new Set('CREATE ALTER DROP INSERT UPDATE DELETE SELECT WITH USE GO TRUNCATE GRANT COMMENT SET PRAGMA'.split(' '));

function isRoutine(ts) {
  let k = 1;
  if (!ts[0] || !['CREATE', 'ALTER'].includes(ts[0].u)) return null;
  while (k < 12 && ts[k] && !['PROCEDURE', 'PROC', 'FUNCTION', 'TRIGGER', 'PACKAGE', 'EVENT', 'TABLE', 'VIEW', 'INDEX', 'DATABASE', 'SCHEMA', 'TYPE'].includes(ts[k].u)) k++;
  return ts[k] && ['PROCEDURE', 'PROC', 'FUNCTION', 'TRIGGER', 'PACKAGE', 'EVENT'].includes(ts[k].u) && ts[k].t === 'id' ? ts[k].u : null;
}

function split(toks, diags) {
  const out = []; let cur = [], depth = 0, opens = [], block = 0, sawBegin = false;
  const flush = (end, term, copy) => { if (cur.length) out.push({ toks: cur, s: cur[0].s, e: end ?? cur[cur.length - 1].e, term, copy }); cur = []; depth = 0; opens = []; block = 0; sawBegin = false; };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], nx = toks[i + 1], pv = cur[cur.length - 1];
    if (t.t === 'delim') { flush(pv?.e, true); continue; }
    if (t.t === 'id' && t.u === 'GO' && t.ls && (!nx || nx.ls)) { flush(pv?.e, true); continue; }
    if (t.v === '/' && t.ls && (!nx || nx.ls)) { flush(pv?.e, true); continue; }
    const routine = cur.length > 1 ? isRoutine(cur) : null;
    if (routine && t.t === 'id') {
      if (t.u === 'BEGIN' && !['TRAN', 'TRANSACTION'].includes(nx?.u)) { block++; sawBegin = true; }
      else if (t.u === 'CASE' && pv?.u !== 'END') block++;
      else if (t.u === 'END' && !['IF', 'LOOP', 'WHILE', 'REPEAT'].includes(nx?.u)) { if (block) block--; }
    }
    if (t.v === ';' && t.t === 'op' && !t.nb) {
      if (block > 0) { cur.push(t); continue; }
      if (opens.length && !routine) diags.push({ s: opens[opens.length - 1].s, e: opens[opens.length - 1].e, sev: 'error', msg: 'Niezamknięty nawias: brakuje )' });
      if (!cur.length) continue;
      flush(pv.e, true, t.copy); continue;
    }
    // Brak średnika: nowe polecenie na początku wiersza
    if (t.ls && t.t === 'id' && STARTERS.has(t.u) && cur.length && !routine && !t.nb) {
      const f = cur[0].u, f2 = cur[1]?.u;
      let brk = false;
      if (t.u === 'CREATE') brk = !(f === 'CREATE' && f2 === 'SCHEMA') && f !== 'EXPLAIN';
      else if (t.u === 'INSERT') brk = !['WITH', 'EXPLAIN'].includes(f) && nx?.u === 'INTO' && pv?.u !== 'AS';
      else if (t.u === 'ALTER' || t.u === 'DROP') brk = ['TABLE', 'VIEW', 'DATABASE', 'SCHEMA'].includes(nx?.u);
      else if (t.u === 'USE' || t.u === 'TRUNCATE' || t.u === 'PRAGMA') brk = isName(nx);
      else if (t.u === 'COMMENT') brk = nx?.u === 'ON';
      else if (t.u === 'SELECT' && !depth) brk = (f === 'INSERT' && cur.some(x => x.u === 'VALUES')) || (f === 'CREATE' && f2 === 'TABLE' && !['AS', ')'].includes(pv?.u) ) || (f === 'CREATE' && f2 === 'TABLE' && pv?.v === ')') || ['USE', 'DROP', 'ALTER'].includes(f) || (f === 'SELECT' && cur.length > 1 && !['UNION', 'ALL', 'EXCEPT', 'INTERSECT', 'MINUS', 'DISTINCT'].includes(pv?.u)) || (f === 'UPDATE' || f === 'DELETE');
      else if ((t.u === 'UPDATE' || t.u === 'DELETE') && !depth) brk = pv?.u !== 'ON' && pv?.u !== 'FOR' && pv?.u !== 'KEY' && pv?.u !== 'DO' && !['WITH', 'EXPLAIN'].includes(f);
      if (brk) {
        if (opens.length) diags.push({ s: opens[opens.length - 1].s, e: opens[opens.length - 1].e, sev: 'error', msg: 'Niezamknięty nawias: brakuje )' });
        else if (f !== 'USE') diags.push({ s: pv.e - 1, e: pv.e, sev: 'warning', msg: `Brakuje średnika przed ${t.u}` });
        flush(pv.e, false);
      }
    }
    if (t.v === '(' && t.t === 'op') { depth++; opens.push(t); }
    if (t.v === ')' && t.t === 'op') { if (depth) { depth--; opens.pop(); } else if (!routine) diags.push({ s: t.s, e: t.e, sev: 'error', msg: 'Zbędny nawias )' }); }
    cur.push(t);
  }
  if (opens.length && cur.length && !isRoutine(cur)) { const o = opens[opens.length - 1]; diags.push({ s: o.s, e: o.e, sev: 'error', msg: 'Niezamknięty nawias: brakuje )' }); }
  flush();
  return out;
}

const TYPES = new Set(`INT INTEGER TINYINT SMALLINT MEDIUMINT BIGINT INT2 INT4 INT8 SERIAL BIGSERIAL SMALLSERIAL DECIMAL DEC NUMERIC NUMBER FLOAT FLOAT4 FLOAT8 REAL DOUBLE MONEY SMALLMONEY BIT BOOL BOOLEAN
CHAR CHARACTER VARCHAR VARCHAR2 NCHAR NVARCHAR NVARCHAR2 TEXT TINYTEXT MEDIUMTEXT LONGTEXT NTEXT CLOB NCLOB STRING CITEXT BPCHAR
DATE TIME DATETIME DATETIME2 SMALLDATETIME DATETIMEOFFSET TIMESTAMP TIMESTAMPTZ TIMETZ YEAR INTERVAL
BLOB TINYBLOB MEDIUMBLOB LONGBLOB BINARY VARBINARY IMAGE BYTEA RAW LONG BFILE UUID UNIQUEIDENTIFIER JSON JSONB XML XMLTYPE ENUM SET INET CIDR MACADDR HSTORE TSVECTOR TSQUERY VECTOR
POINT LINE POLYGON GEOMETRY GEOGRAPHY LINESTRING BOX CIRCLE LSEG PATH ROWVERSION HIERARCHYID SQL_VARIANT OID NAME INT4RANGE INT8RANGE NUMRANGE TSRANGE TSTZRANGE DATERANGE ANY BINARY_FLOAT BINARY_DOUBLE ROWID SYSNAME NATIONAL SIGNED UNSIGNED`.split(/\s+/));
const TYPE2 = new Set('UNSIGNED SIGNED ZEROFILL PRECISION VARYING WITH WITHOUT TIME ZONE LOCAL LARGE OBJECT RAW BYTE CHAR CHARACTER VARCHAR INT INTEGER TO SECOND MONTH'.split(' '));
const COLKW = new Set('CONSTRAINT PRIMARY KEY NOT NULL UNIQUE DEFAULT CHECK REFERENCES FOREIGN AUTO_INCREMENT AUTOINCREMENT IDENTITY GENERATED COMMENT COLLATE CHARSET ON AS VIRTUAL STORED PERSISTED ENABLE DISABLE ROWGUIDCOL SPARSE INVISIBLE VISIBLE FIRST AFTER USING DEFERRABLE INITIALLY MATCH NO ENFORCED CLUSTERED NONCLUSTERED MASKED SRID COLUMN_FORMAT STORAGE HIDDEN'.split(' '));
const RESERVED = new Set('SELECT FROM WHERE TABLE CREATE INSERT UPDATE DELETE ORDER GROUP PRIMARY FOREIGN CONSTRAINT CHECK REFERENCES UNIQUE DEFAULT NOT NULL AND OR JOIN VALUES INTO'.split(' '));

export function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i), pp;
  for (let i = 1; i <= a.length; i++) {
    const r = [i];
    for (let j = 1; j <= b.length; j++) {
      r[j] = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) r[j] = Math.min(r[j], pp[j - 2] + 1);
    }
    pp = p; p = r;
  }
  return p[b.length];
}
export function suggest(w, list) {
  const u = w.toUpperCase(); let best = null, bd = 9;
  for (const x of list) { const d = lev(u, x.toUpperCase()); if (d < bd) { bd = d; best = x; } }
  return best && bd > 0 && bd <= (u.length <= 4 ? 1 : 2) && bd < u.length - 1 ? best : null;
}
const did = (w, l) => { const s = suggest(w, l); return s ? `. Czy chodziło o ${s}?` : ''; };

export const q = n => '"' + String(n).replace(/"/g, '""') + '"';
export const lit = s => "'" + String(s).replace(/'/g, "''") + "'";

export function typeClass(type) {
  const t = (type || '').toUpperCase();
  if (/^(ENUM|SET)\b/.test(t)) return 'tekst';
  if (/BOOL|^BIT\b/.test(t)) return 'liczba';
  if (/^(U?INT|INTEGER|TINYINT|SMALLINT|MEDIUMINT|BIGINT|.*SERIAL|DEC|NUM|FLOAT|REAL|DOUBLE|MONEY|SMALLMONEY|YEAR|BINARY_)/.test(t) && !/^INTERVAL|RANGE/.test(t)) return 'liczba';
  if (/CHAR|TEXT|CLOB|STRING/.test(t)) return 'tekst';
  if (/^(DATE|TIME|SMALLDATETIME)/.test(t)) return 'data';
  if (/UUID|UNIQUEIDENTIFIER/.test(t)) return 'uuid';
  return null;
}

function sqliteType(c) {
  const t = (c.type || '').toUpperCase().trim();
  if (!t) return '';
  if (/SERIAL/.test(t)) return 'INTEGER';
  if (/^(ENUM|SET|UUID|UNIQUEIDENTIFIER|JSON|JSONB|XML|XMLTYPE|INTERVAL|POINT|TIME|TIMETZ|INET|CIDR|STRING)\b/.test(t) || /MAX|\[/.test(t)) return /BINARY/.test(t) ? 'BLOB' : 'TEXT';
  if (/BINARY|BYTEA|IMAGE|^RAW/.test(t)) return 'BLOB';
  if (/^(INT|TINYINT|SMALLINT|MEDIUMINT|BIGINT)\b/.test(t)) return t.replace(/\s*\(.*?\)/, '').replace(/ (SIGNED|ZEROFILL)/g, '');
  if (/^[A-Z][A-Z0-9_]*( [A-Z]+)*(\(\d+(,\s*\d+)?\))?$/.test(t)) return t;
  return typeClass(t) === 'liczba' ? 'NUMERIC' : 'TEXT';
}

/* ---------- tłumaczenie poleceń na SQLite (token po tokenie, z mapą pozycji) ---------- */
const FN = { ISNULL: 'ifnull', NVL: 'ifnull', LEFT: 'fn_left', RIGHT: 'fn_right', IF: 'iif', LEN: 'length', CHAR_LENGTH: 'length', CHARACTER_LENGTH: 'length', DATALENGTH: 'length', SUBSTRING: 'substr', UCASE: 'upper', LCASE: 'lower', REPLACE: 'replace', RAND: 'fn_rand', CHARINDEX: 'fn_charindex', DATEDIFF: 'fn_datediff', DATEADD: 'fn_dateadd', GETDATE: 'now', SYSDATETIME: 'now', LOCALTIMESTAMP: 'now', GETUTCDATE: 'utcnow', UTC_TIMESTAMP: 'utcnow', CURDATE: 'fn_curdate', CURTIME: 'fn_curtime', NEWID: 'fn_uuid', UUID: 'fn_uuid', GEN_RANDOM_UUID: 'fn_uuid', UUID_GENERATE_V4: 'fn_uuid', SYS_GUID: 'fn_uuid', FORMAT: 'fn_format', EXTRACT: 'fn_extract', GREATEST: 'max', LEAST: 'min', POSITION: 'fn_charindex', LOCATE: 'fn_charindex', DATE_TRUNC: 'fn_trunc_to', EOMONTH: 'last_day', STDEV: 'stddev', STDDEV_SAMP: 'stddev', VAR_SAMP: 'variance', TO_TIMESTAMP: 'to_date' };
const UNITS = { YY: 'year', YYYY: 'year', YEAR: 'year', QUARTER: 'quarter', QQ: 'quarter', MM: 'month', M: 'month', MONTH: 'month', DAY: 'day', DD: 'day', D: 'day', WEEK: 'week', WK: 'week', WW: 'week', HOUR: 'hour', HH: 'hour', MINUTE: 'minute', MI: 'minute', N: 'minute', SECOND: 'second', SS: 'second', S: 'second' };

const mk = (v, s, t = 'id') => ({ t, v, u: t === 'id' ? v.toUpperCase() : v, s, e: s });
const OPS = new Set(['+', '-']);
function closing(ts, i) { let d = 0; for (; i < ts.length; i++) { if (ts[i].t !== 'op') continue; if (ts[i].v === '(') d++; if (ts[i].v === ')' && --d === 0) return i; } return ts.length - 1; }
const items0 = ts => { const o = [[]]; let d = 0; for (const t of ts) { if (t.t === 'op') { if (t.v === '(') d++; if (t.v === ')') d--; if (t.v === ',' && !d) { o.push([]); continue; } } o.at(-1).push(t); } return o; };
// Przepisania wymagające spojrzenia na kilka tokenów naraz
function prepare(ts, ctx) {
  let out = ts; const d = ctx.dialect; const has = r => ts.some(t => t.t === 'id' && r.test(t.u));
  if (has(/^(TRIM)$/) && has(/^FROM$/)) { out = []; for (let i = 0; i < ts.length; i++) { const t = ts[i]; if (t.u === 'TRIM' && t.t === 'id' && ts[i + 1]?.v === '(') { const e = closing(ts, i + 1), a = ts.slice(i + 2, e); let dp = 0; const f = a.findIndex(x => { if (x.v === '(') dp++; if (x.v === ')') dp--; return !dp && x.u === 'FROM' && x.t === 'id'; }); if (f >= 0) { const w = /^(BOTH|LEADING|TRAILING)$/.test(a[0].u) ? a[0].u : null, ch = a.slice(w ? 1 : 0, f); out.push({ ...t, v: w === 'LEADING' ? 'ltrim' : w === 'TRAILING' ? 'rtrim' : 'trim', u: '' }, ts[i + 1], ...a.slice(f + 1), ...(ch.length ? [mk(',', t.s, 'op'), ...ch] : []), ts[e]); i = e; continue; } } out.push(t); } ts = out; }
  if (has(/^(SUBSTRING|SUBSTR|POSITION)$/)) { const st = []; out = ts.map((t, i) => { if (t.v === '(' && t.t === 'op') st.push(ts[i - 1]?.t === 'id' ? ts[i - 1].u : ''); else if (t.v === ')' && t.t === 'op') st.pop(); else if (t.t === 'id' && ((/^SUBSTR/.test(st.at(-1)) && /^(FROM|FOR)$/.test(t.u)) || (st.at(-1) === 'POSITION' && t.u === 'IN'))) return { ...t, t: 'op', v: ',', u: ',' }; return t; }); ts = out; }
  // końcówki bez znaczenia w podglądzie
  const k = ts.findIndex((t, i) => t.t === 'id' && ((t.u === 'OPTION' && ts[i + 1]?.v === '(') || (t.u === 'FOR' && /^(UPDATE|SHARE)$/.test(ts[i + 1]?.u) && i > 3 && ts[0].u !== 'CREATE'))); if (k > 0) ts = ts.slice(0, k);
  if (d === 'mssql') ts = ts.filter((t, i) => !(['NOLOCK', 'ROWLOCK', 'UPDLOCK', 'HOLDLOCK'].includes(t.u) && ts[i - 1]?.v === '(' && ts[i + 1]?.v === ')') && !(t.v === '(' && ['NOLOCK', 'ROWLOCK', 'UPDLOCK', 'HOLDLOCK'].includes(ts[i + 1]?.u) && ts[i + 2]?.v === ')') && !(t.v === ')' && ['NOLOCK', 'ROWLOCK', 'UPDLOCK', 'HOLDLOCK'].includes(ts[i - 1]?.u) && ts[i - 2]?.v === '(') && !(t.u === 'WITH' && ts[i + 1]?.v === '(' && ['NOLOCK', 'ROWLOCK', 'UPDLOCK', 'HOLDLOCK'].includes(ts[i + 2]?.u)));
  // T-SQL: tekst + tekst
  if (d === 'mssql' && ts.some(t => t.v === '+' && t.t === 'op')) {
    const dep = []; let x = 0; for (const t of ts) { if (t.v === ')' && t.t === 'op') x--; dep.push(x); if (t.v === '(' && t.t === 'op') x++; }
    const stop = t => (t.t === 'op' && [',', '=', '<', '>', '<=', '>=', '<>', '!=', ';'].includes(t.v)) || (t.t === 'id' && /^(SELECT|FROM|WHERE|AND|OR|AS|THEN|ELSE|WHEN|END|SET|BY|ON|LIKE|IN|GROUP|ORDER|HAVING|VALUES|DISTINCT)$/.test(t.u));
    const isT = (i) => { const t = ts[i]; if (t.t === 'str') return true; if (ts[i + 1]?.v === '(' && t.t === 'id') return /^(CONCAT|UPPER|LOWER|LEFT|RIGHT|SUBSTRING|TRIM|LTRIM|RTRIM|REPLACE|FORMAT|STR|CHAR)$/.test(t.u) || (/^(CAST|CONVERT)$/.test(t.u) && ts.slice(i, closing(ts, i + 1)).some(z => /CHAR|TEXT/.test(z.u))) || (/^(ISNULL|COALESCE)$/.test(t.u) && ts.slice(i, closing(ts, i + 1)).some((z, j) => z.t === 'str' || ctx.colType?.(z.v) === 'tekst')); return isName(t) && ts[i + 1]?.v !== '.' && ctx.colType?.(t.v) === 'tekst'; };
    ts = ts.map((t, i) => { if (t.v !== '+' || t.t !== 'op') return t; let a = i, b = i; while (a > 0 && dep[a - 1] >= dep[i] && !(dep[a - 1] === dep[i] && stop(ts[a - 1]))) a--; while (b < ts.length - 1 && dep[b + 1] >= dep[i] && !(dep[b + 1] === dep[i] && stop(ts[b + 1]))) b++; const at = []; for (let j = a; j <= b; j++) if (dep[j] === dep[i]) at.push(j); const num = j => ts[j].t === 'num' || (isName(ts[j]) && ts[j + 1]?.v !== '(' && ts[j + 1]?.v !== '.' && ctx.colType?.(ts[j].v) === 'liczba') || (ts[j].v === '(' && ts[j].t === 'op' && !(ts[j - 1]?.t === 'id' && !stop(ts[j - 1])) && (() => { const e = closing(ts, j); let n = false; for (let k = j + 1; k < e; k++) { if (isT(k)) return false; if (num(k)) n = true; } return n; })()); return at.some(isT) && !at.some(num) ? { ...t, v: '||' } : t; });
  }
  // data ± dni, data − data, data ± INTERVAL
  if (d !== 'sqlite' && ts.some(t => OPS.has(t.v) && t.t === 'op')) {
    const isD = a => a.length && (a[0].dt || (a[0].v === '(' && closing(a, 0) === a.length - 1 && isD(a.slice(1, -1))) || (/^(DATE|TIMESTAMP)$/.test(a[0].u) && a[1]?.t === 'str') || (/^(COALESCE|IFNULL|ISNULL|NVL|MAX|MIN|DATE_ADD|DATE_SUB|DATEADD|ADD_MONTHS)$/.test(a[0].u) && a[1]?.v === '(' && items0(a.slice(2, -1)).some(isD)) || (a[0].u === 'CAST' && /^(DATE|TIMESTAMP|DATETIME)$/.test(a.at(-2)?.u)) || ((a.length <= 3 && isName(a.at(-1)) && (ctx.colType?.(a.at(-1).v) === 'data' || /^(CURRENT_DATE|CURRENT_TIMESTAMP|SYSDATE|LOCALTIMESTAMP)$/.test(a.at(-1).u))) || (a[0].t === 'id' && a[1]?.v === '(' && (/^(NOW|GETDATE|CURDATE|SYSDATETIME|TO_DATE|DATE_TRUNC|LAST_DAY)$/.test(a[0].u) || (a[0].u === 'TRUNC' && isD(a.slice(2, -1)))))));
    for (let i = 1; i < ts.length - 1; i++) {
      if (!(OPS.has(ts[i].v) && ts[i].t === 'op')) continue; let a = i - 1, z = i + 1;
      if (ts[a].v === ')') { let dd = 0; for (; a >= 0; a--) { if (ts[a].v === ')') dd++; if (ts[a].v === '(' && !--dd) break; } if (ts[a - 1]?.t === 'id' && !COLKW.has(ts[a - 1].u) && !/^(IN|AND|OR|SELECT|WHERE|VALUES|ON|BY|THEN|ELSE|WHEN|SET)$/.test(ts[a - 1].u)) a--; }
      while (ts[a - 1]?.v === '.' && isName(ts[a - 2])) a -= 2; if (ts[a].t === 'str' && /^(DATE|TIMESTAMP)$/.test(ts[a - 1]?.u)) a--; const L = ts.slice(a, i); let R, iv = null;
      if (ts[z].u === 'INTERVAL' && ts[z].t === 'id') { if (ts[z + 1]?.t === 'str') { const w = ts[z + 1].v; let e = z + 2, u = ''; if (ts[e]?.t === 'id' && UNITS[ts[e].u]) u = ' ' + UNITS[ts[e++].u]; iv = mk(w + u, ts[z].s, 'str'); z = e; } else if (ts[z + 1] && UNITS[ts[z + 2]?.u]) { iv = mk(ts[z + 1].v + ' ' + UNITS[ts[z + 2].u], ts[z].s, 'str'); z += 3; } else continue; R = [iv]; }
      else { let e = z; if (ts[e].v === '(') e = closing(ts, e); else if (/^(DATE|TIMESTAMP)$/.test(ts[e].u) && ts[e + 1]?.t === 'str') e++; else { while (ts[e + 1]?.v === '.') e += 2; if (ts[e + 1]?.v === '(') e = closing(ts, e + 1); } R = ts.slice(z, e + 1); z = e + 1; }
      if (!iv && !isD(L) && !(isD(R) && ts[i].v === '-')) continue; const s = ts[i].s;
      ts = [...ts.slice(0, a), { ...mk('fn_dop', L[0].s), dt: !(ts[i].v === '-' && !iv && isD(R)) }, mk('(', s, 'op'), mk(ts[i].v, s, 'str'), mk(',', s, 'op'), ...L, mk(',', s, 'op'), ...R, mk(')', s, 'op'), ...ts.slice(z)]; i = a + L.length + R.length + 5; }
  }
  return ts;
}
function translate(ts, ctx) {
  ts = prepare(ts, ctx);
  let out = '', lastDot = false; const map = [];
  const emit = (s, t, glue) => { if (!s) return; if (out && !glue) out += ' '; map.push([out.length, t.s]); out += s; lastDot = s === '.'; };
  let top = null, depth = 0; const fnStack = [];
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i], nx = ts[i + 1], pv = ts[i - 1];
    const dot = lastDot || (t.v === '.' && t.t === 'op');
    if (t.v === '(') { depth++; fnStack.push(pv?.t === 'id' ? pv.u : ''); }
    if (t.v === ')') { fnStack.pop(); if (top && top.depth === depth) { emit('LIMIT ' + top.n, top.t); top = null; } depth--; }
    // przedrostek schematu/bazy: dbo.tabela, public.tabela
    if (isName(t) && nx?.v === '.' && ctx.schemas.has(t.v.toLowerCase()) && isName(ts[i + 2]) && !ctx.aliases?.has(t.v.toLowerCase())) { const full = t.v + '.' + ts[i + 2].v; if (ctx.canon?.(full, true)) { emit(q(ctx.canon(full, true)), t, dot); i += 2; } else i++; continue; }
    if (isName(t) && /[^\x00-\x7f]|#/.test(t.v) && ctx.canon) { const c = ctx.canon(t.v) || (/#/.test(t.v) ? t.v : null); if (c && (c !== t.v || /#/.test(c))) { emit(q(c), t, dot); continue; } }
    if (t.t === 'str') { emit(t.hex ? "x'" + t.v + "'" : lit(t.v), t, dot); continue; }
    if (t.t === 'qid') { emit(t.q === '"' ? '"' + t.v.replace(/"/g, '""') + '"' : q(t.v), t, dot); continue; }
    if (t.t === 'op') {
      if (t.v === '::') { // rzutowanie z PostgreSQL
        i++; while (ts[i + 1]?.v === '.') i += 2; while (ts[i + 1] && (TYPE2.has(ts[i + 1].u) && ts[i + 1].t === 'id' && ts[i + 1].u !== 'WITH')) i++;
        if (ts[i + 1]?.v === '(') { while (ts[i] && ts[i].v !== ')') i++; }
        while (ts[i + 1]?.v === '[' && ts[i + 2]?.v === ']') i += 2;
        continue;
      }
      if (t.v === '~') { const ci = nx?.v === '*'; if (ts[i + 1 + ci]?.t === 'str') { emit('REGEXP ' + lit((ci ? '(?i)' : '') + ts[i + 1 + ci].v), t); i += 1 + ci; continue; } }
      if (t.v === '!' && nx?.v === '~') { emit('NOT', t); continue; }
      emit(t.v, t, t.v === '.' || (t.v === '(' && pv?.t === 'id' && !COLKW.has(pv.u))); continue;
    }
    if (t.t === 'id' && pv?.v !== '.') {
      const u = t.u, call = nx?.v === '(';
      if (fnStack.length && UNITS[u] && ['DATEDIFF', 'DATEADD', 'TIMESTAMPDIFF', 'DATEPART', 'EXTRACT'].includes(fnStack.at(-1)) && pv?.v === '(' && (nx?.v === ',' || nx?.u === 'FROM') && !(fnStack.at(-1) === 'DATEDIFF' && items0(ts.slice(i, closing(ts, i - 1))).length < 3)) {
        emit(lit(UNITS[u]), t); if (nx.u === 'FROM') { emit(',', nx); i++; } continue;
      }
      if (u === 'INTERVAL' && ['DATE_ADD', 'DATE_SUB', 'ADDDATE', 'SUBDATE'].includes(fnStack.at(-1))) {
        // INTERVAL n JEDNOSTKA -> (n) || ' jednostka'
        let j = i + 1; while (ts[j] && !(ts[j].t === 'id' && UNITS[ts[j].u])) j++;
        if (ts[j]) { const r = translate(ts.slice(i + 1, j), ctx); emit(`((${r.sql}) || ' ${UNITS[ts[j].u]}')`, t); i = j; continue; }
      }
      if ((u === 'DATE' || u === 'TIMESTAMP' || u === 'TIME') && nx?.t === 'str') continue;
      if (u === 'TOP' && ['SELECT', 'DISTINCT', 'ALL'].includes(pv?.u) && (nx?.t === 'num' || nx?.v === '(')) {
        if (nx.v === '(') { top = { n: ts[i + 2]?.v, depth, t }; i += 3; } else { top = { n: nx.v, depth, t }; i++; }
        continue;
      }
      if (u === 'OFFSET' && /^ROWS?$/.test(ts[i + 2]?.u)) {
        const off = nx.v; let j = i + 3, lim = -1;
        if (ts[j]?.u === 'FETCH') { lim = ts[j + 2]?.v; j += 3; while (ts[j] && /^(ROWS?|ONLY)$/.test(ts[j].u)) j++; }
        emit(`LIMIT ${lim} OFFSET ${off}`, t); i = j - 1; continue;
      }
      if (u === 'FETCH' && /^(FIRST|NEXT)$/.test(nx?.u)) { let j = i + 2, lim = 1; if (ts[j]?.t === 'num') lim = ts[j++].v; while (ts[j] && /^(ROWS?|ONLY)$/.test(ts[j].u)) j++; emit('LIMIT ' + lim, t); i = j - 1; continue; }
      if (u === 'FROM' && nx?.u === 'DUAL') { i++; continue; }
      if (u === 'MINUS' && nx?.u === 'SELECT') { emit('EXCEPT', t); continue; }
      if (u === 'SEPARATOR' && fnStack.at(-1) === 'GROUP_CONCAT') { emit(',', t); continue; }
      if (u === 'IGNORE' && pv?.u === 'INSERT') { emit('OR IGNORE', t); continue; }
      if (u === 'SYSDATE' || u === 'LOCALTIMESTAMP' && !call) { emit(call ? 'now' : 'now()', t); continue; }
      if (u === 'ILIKE') { emit('LIKE', t); continue; }
      if (u === 'WITH' && nx?.v === '(' && /^(NOLOCK|ROWLOCK|UPDLOCK|HOLDLOCK)$/.test(ts[i + 2]?.u)) { i += 3; continue; }
      if (call && ctx.query && (u === 'UPPER' || u === 'LOWER')) { emit('fn_' + t.v.toLowerCase(), t); continue; }
      if (call && FN[u] && !(u === 'REPLACE' || ((u === 'LEFT' || u === 'RIGHT') && false))) { emit(FN[u], t); continue; }
      if (u === 'CAST' || u === 'CONVERT') { emit(t.v, t); continue; }
      emit(t.v, t); continue;
    }
    emit(t.v, t, dot);
  }
  if (top) emit('LIMIT ' + top.n, top.t);
  return { sql: out, map };
}

/* ---------- parser właściwy ---------- */
export function compile(src, opts = {}) {
  const dialect = opts.dialect && opts.dialect !== 'auto' ? opts.dialect : detectDialect(src);
  const { toks, comments, errors } = tokenize(src, dialect);
  const diags = errors.map(e => ({ ...e, sev: 'error' }));
  const err = (t, msg, sev = 'error') => diags.push({ s: t.s, e: Math.max(t.e, t.s + 1), sev, msg });
  let model = opts.base ? structuredClone(opts.base) : { tables: new Map(), views: new Map(), types: new Map(), indexes: [] };
  let saved = null;
  const ctx = { dialect, schemas: new Set(['dbo', 'public', 'main', 'pg_catalog']) };
  ctx.canon = (n, only) => { const k = n.toLowerCase(), t = model.tables.get(k) || model.views.get(k); if (t || only) return t?.name; for (const T of model.tables.values()) for (const c of T.columns) if (c.name.toLowerCase() === k) return c.name; return null; };
  ctx.colType = n => { const k = String(n).toLowerCase(); let r = null; for (const T of model.tables.values()) for (const c of T.columns) if (c.name.toLowerCase() === k) { const x = typeClass(c.type); if (r && r !== x) return null; r = x; } return r; };
  const stmts = split(toks, diags);
  const ops = []; let skipped = 0, fkOff = false;
  const key = n => n.toLowerCase();
  const findT = n => model.tables.get(key(n));
  const allNames = () => [...model.tables.values(), ...model.views.values()].map(t => t.name);
  // nazwy wszystkich tabel w skrypcie: rozróżnia „brak tabeli” od „zdefiniowana niżej”
  const later = new Map();
  for (const st of stmts) {
    const a = st.toks; if (a[0].u !== 'CREATE') continue;
    let k = 1; while (a[k] && /^(TEMP|TEMPORARY|GLOBAL|LOCAL|UNLOGGED|OR|REPLACE)$/.test(a[k].u)) k++;
    if (a[k]?.u === 'SCHEMA' || a[k]?.u === 'DATABASE') { k++; while (/^(IF|NOT|EXISTS|AUTHORIZATION)$/.test(a[k]?.u)) k++; if (isName(a[k])) ctx.schemas.add(key(a[k].v)); }
    if (a[k]?.u === 'TABLE') { k++; while (/^(IF|NOT|EXISTS)$/.test(a[k]?.u) && a[k].t === 'id') k++; while (a[k + 1]?.v === '.' && isName(a[k + 2])) { ctx.schemas.add(key(a[k].v)); k += 2; } if (isName(a[k])) later.set(key(a[k].v), a[k].s); }
  }

  class Cur {
    constructor(ts, i = 0) { this.ts = ts; this.i = i; }
    get p() { return this.ts[this.i]; }
    at(k) { return this.ts[this.i + k]; }
    is(...w) { return w.every((x, k) => { const t = this.ts[this.i + k]; return t && t.t !== 'str' && t.t !== 'qid' && t.u === x; }); }
    eat(...w) { if (this.is(...w)) { this.i += w.length; return true; } return false; }
    any(...w) { return this.p && this.p.t === 'id' && w.includes(this.p.u); }
    get end() { return this.i >= this.ts.length; }
    get last() { return this.ts[Math.min(this.i, this.ts.length) - 1] || this.ts[0]; }
    name() { // schemat.nazwa -> ostatni człon
      if (!isName(this.p)) return null;
      let t = this.ts[this.i++], schema = null;
      while (this.p?.v === '.' && isName(this.at(1))) { schema = t.v; this.i++; t = this.ts[this.i++]; }
      const full = schema && schema + '.' + t.v; return { v: full && model.tables.has(key(full)) ? model.tables.get(key(full)).name : t.v, s: t.s, e: t.e, schema, t };
    }
    group() { // zawartość nawiasu bez nawiasów
      if (this.p?.v !== '(') return null;
      let d = 0; const a = this.i + 1;
      while (this.i < this.ts.length) { const v = this.ts[this.i]; if (v.t === 'op') { if (v.v === '(') d++; if (v.v === ')' && --d === 0) { this.i++; const g = this.ts.slice(a, this.i - 1); g.close = v; return g; } } this.i++; }
      const g = this.ts.slice(a); g.open = true; return g;
    }
  }
  const items = ts => { const out = []; let d = 0, cur = []; for (const t of ts) { if (t.t === 'op') { if (t.v === '(') d++; if (t.v === ')') d--; if (t.v === ',' && !d) { cur.comma = t; out.push(cur); cur = []; continue; } } cur.push(t); } out.push(cur); return out; };
  const cols = c => { const g = c.group(); return g ? items(g).filter(x => x.length).map(x => ({ v: x[0].v, s: x[0].s, e: x[0].e, expr: x.length > 1 && x[1].v === '(' || x[0].v === '(' })) : null; };
  const text = ts => ts.length ? src.slice(ts[0].s, ts[ts.length - 1].e).replace(/\s+/g, ' ') : '';

  function refs(c, fk) {
    const n = c.name(); if (!n) { err(c.p || c.last, 'Po REFERENCES podaj nazwę tabeli'); return null; }
    fk.table = n.v; fk.ts = n.s; fk.te = n.e;
    if (c.p?.v === '(') { const g = cols(c); fk.refCols = g.map(x => x.v); fk.refTok = g; }
    for (;;) {
      if (c.eat('MATCH')) { c.i++; continue; }
      if (c.is('ON', 'DELETE') || c.is('ON', 'UPDATE')) {
        const w = c.at(1).u; c.i += 2; let a = null;
        if (c.eat('CASCADE')) a = 'CASCADE'; else if (c.eat('RESTRICT')) a = 'RESTRICT'; else if (c.eat('NO', 'ACTION')) a = 'NO ACTION'; else if (c.eat('SET', 'NULL')) a = 'SET NULL'; else if (c.eat('SET', 'DEFAULT')) a = 'SET DEFAULT';
        else err(c.p || c.last, `Po ON ${w} oczekiwano: CASCADE, RESTRICT, SET NULL, SET DEFAULT lub NO ACTION`), c.p && c.i++;
        fk[w === 'DELETE' ? 'onDelete' : 'onUpdate'] = a; continue;
      }
      if (c.eat('NOT', 'DEFERRABLE')) continue;
      if (c.eat('DEFERRABLE')) { fk.defer = fk.defer || 'DEFERRABLE'; continue; }
      if (c.eat('INITIALLY')) { if (c.p?.u === 'DEFERRED') fk.defer = 'DEFERRABLE INITIALLY DEFERRED'; c.i++; continue; }
      if (c.eat('NOT', 'VALID') || c.eat('NOT', 'FOR', 'REPLICATION') || c.eat('ENABLE') || c.eat('DISABLE') || c.eat('NOVALIDATE') || c.eat('VALIDATE')) continue;
      break;
    }
    return fk;
  }
  function skipIdxOpts(c) {
    for (;;) {
      if (c.eat('CLUSTERED') || c.eat('NONCLUSTERED') || c.eat('ASC') || c.eat('DESC') || c.eat('ENABLE') || c.eat('DISABLE') || c.eat('VALIDATE') || c.eat('NOVALIDATE') || c.eat('DEFERRABLE')) continue;
      if (c.eat('USING')) { if (c.eat('INDEX')) { c.name(); continue; } c.i++; continue; }
      if (c.is('WITH') && c.at(1)?.v === '(') { c.i++; c.group(); continue; }
      if (c.is('ON') && !['DELETE', 'UPDATE', 'CONFLICT'].includes(c.at(1)?.u)) { c.i++; c.name(); continue; }
      if (c.eat('ON', 'CONFLICT')) { c.i++; continue; }
      if (c.eat('INITIALLY')) { c.i++; continue; }
      if (c.eat('NULLS', 'NOT', 'DISTINCT')) continue;
      if (c.eat('COMMENT')) { c.i++; continue; }
      break;
    }
  }
  function constraint(c, T) { // zwraca true, gdy rozpoznano ograniczenie tabeli
    let name = null; const st = c.i;
    if (c.is('CONSTRAINT')) {
      c.i++;
      if (isName(c.p) && !(c.any('PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK') && c.p.t === 'id')) name = c.ts[c.i++].v;
    }
    if (c.eat('PRIMARY', 'KEY')) {
      skipIdxOpts(c); if (isName(c.p) && c.at(1)?.v === '(') c.i++;
      const g = cols(c); if (!g || !g.length) { err(c.last, 'PRIMARY KEY wymaga listy kolumn w nawiasie'); return true; }
      if (T.pk.length) err(c.ts[st], `Tabela ${T.name} ma już klucz główny`);
      T.pk = g.map(x => x.v); T.pkTok = g; T.pkName = name; skipIdxOpts(c); return true;
    }
    if (c.is('UNIQUE') && !(T.columns && COLKW.has(c.at(1)?.u) === false && TYPES.has(c.at(1)?.u))) {
      c.i++; c.eat('KEY') || c.eat('INDEX'); skipIdxOpts(c);
      if (isName(c.p)) name = c.ts[c.i++].v;
      const g = cols(c); if (!g || !g.length) { err(c.last, 'UNIQUE wymaga listy kolumn w nawiasie'); return true; }
      T.uniques.push({ name, cols: g.map(x => x.v), tok: g }); skipIdxOpts(c); return true;
    }
    if (c.eat('FOREIGN', 'KEY')) {
      if (isName(c.p)) name = name || c.ts[c.i].v, c.i++;
      const g = cols(c); if (!g || !g.length) { err(c.last, 'FOREIGN KEY wymaga listy kolumn w nawiasie'); return true; }
      if (!c.eat('REFERENCES')) { err(c.p || c.last, 'Po FOREIGN KEY (…) oczekiwano REFERENCES'); return true; }
      const fk = refs(c, { name, cols: g.map(x => x.v), tok: g, s: c.ts[st].s }); if (fk) T.fks.push(fk);
      return true;
    }
    if (c.is('CHECK') && (c.at(1)?.v === '(' || c.at(1)?.u === 'NOT')) { c.i++; c.eat('NOT', 'FOR', 'REPLICATION'); const g = c.group(); T.checks.push({ name, ts: g, text: text(g) }); c.eat('NOT', 'ENFORCED') || c.eat('ENFORCED') || c.eat('NO', 'INHERIT'); skipIdxOpts(c); return true; }
    if (c.eat('DEFAULT')) { const a = c.i; while (!c.end && !c.is('FOR')) { if (c.p.v === '(') c.group(); else c.i++; } const df = c.ts.slice(a, c.i); if (!c.eat('FOR')) { err(c.last, 'Po DEFAULT … oczekiwano FOR kolumna'); return true; } const x = c.name(), o = x && T.columns.find(y => key(y.name) === key(x.v)); if (o) { o.def = df; o.defText = text(df); o.defName = name; } else err(x || c.last, x ? `Brak kolumny ${x.v} w tabeli ${T.name}` : 'Po FOR podaj kolumnę'); return true; }
    if (c.is('EXCLUDE')) { c.i = c.ts.length; return true; }
    if (name !== null || c.i !== st) { err(c.p || c.last, 'Po CONSTRAINT oczekiwano PRIMARY KEY, FOREIGN KEY, UNIQUE lub CHECK'); c.i = c.ts.length; return true; }
    if (c.any('KEY', 'INDEX', 'FULLTEXT', 'SPATIAL')) {
      const save = c.i; c.i++; c.eat('KEY') || c.eat('INDEX');
      const n = isName(c.p) && c.at(1)?.v === '(' ? c.p : null;
      if ((n && !TYPES.has(n.u)) || c.p?.v === '(' || (isName(c.p) && c.at(1)?.u === 'USING')) { if (isName(c.p)) c.i++; skipIdxOpts(c); const g = cols(c) || []; model.indexes.push({ name: n?.v || `idx_${T.name}_${g.map(x => x.v).join('_')}`, table: T.name, cols: g.map(x => x.v), tok: g, inline: true }); skipIdxOpts(c); return true; }
      c.i = save;
    }
    return false;
  }
  function column(ts, T, more) {
    const c = new Cur(ts); const nt = c.p;
    if (!isName(nt)) { err(nt, `Oczekiwano nazwy kolumny, jest „${nt.v}”`); return null; }
    if (nt.t === 'id' && RESERVED.has(nt.u)) { err(nt, `„${nt.v}” to słowo zastrzeżone. Ujmij nazwę w cudzysłów albo ją zmień`); }
    c.i++;
    const col = { name: nt.v, s: nt.s, e: nt.e, type: '', nn: false, auto: false, def: null, desc: '', enumVals: null };
    if (c.p && c.p.t !== 'op' && !(c.p.t === 'id' && COLKW.has(c.p.u) )) {
      const a = c.i, tt = c.p;
      if (tt.t === 'str' || tt.t === 'num') err(tt, `Oczekiwano typu kolumny, jest ${src.slice(tt.s, tt.e)}`), c.i++;
      else {
        const n = c.name();
        while (c.p?.t === 'id' && TYPE2.has(c.p.u) && !(c.is('CHARACTER', 'SET')) && !(c.is('CHAR', 'SET'))) c.i++;
        if (c.p?.v === '(') {
          const g = c.group();
          if (/^(ENUM|SET)$/i.test(n.v)) col.enumVals = g.filter(x => x.t === 'str').map(x => x.v), col.isSet = /^SET$/i.test(n.v);
          else if (!g.length) err(c.last, `Pusty nawias po typie ${n.v}`);
          else if (/CHAR|^(DECIMAL|DEC|NUMERIC|NUMBER|FLOAT|INT|BIGINT|BINARY|VARBINARY)/i.test(n.v)) { const b = items(g).find(x => !x.length || !(x[0].t === 'num' || /^(MAX|\*|-)$/.test(x[0].u))); if (b) err(b[0] || c.last, `W nawiasie po ${n.v.toUpperCase()} oczekiwano liczby`); }
        }
        while (c.p?.t === 'id' && TYPE2.has(c.p.u) && !c.is('CHARACTER', 'SET')) c.i++;
        while (c.p?.v === '[') { while (c.p && c.p.v !== ']') c.i++; c.i++; }
        c.eat('ARRAY');
        col.type = text(ts.slice(a, c.i)); col.typeName = n.v.toUpperCase();
        if (n.t.t === 'id' && !n.schema) col.type = col.type.replace(/^[^\s(]+(\s+(precision|varying|unsigned))*/i, x => x.toUpperCase());
        const ut = model.types.get(key(n.v));
        if (ut) col.enumVals = ut.vals;
        else if (!TYPES.has(col.typeName) && !n.schema && n.t.t === 'id') { const s = suggest(n.v, TYPES); err(n, `Nieznany typ „${n.v}”` + (s ? `. Czy chodziło o ${s}?` : ''), s ? 'error' : 'warning'); }
        if (/^(VARCHAR|VARCHAR2|NVARCHAR2)$/.test(col.typeName) && !/\(/.test(col.type) && ['mysql', 'oracle'].includes(dialect)) err(n, `${col.typeName} wymaga długości, np. ${col.typeName}(100)`);
        if (/SERIAL/.test(col.typeName)) col.auto = true, col.nn = true;
      }
    } else if (!c.is('AS') && !c.is('GENERATED')) err(nt, `Kolumna ${nt.v} nie ma typu`, 'warning');
    let cname = null;
    while (!c.end) {
      const t = c.p, i0 = c.i;
      if (c.eat('CONSTRAINT')) { if (isName(c.p)) cname = c.ts[c.i++].v; else err(c.p || t, 'Po CONSTRAINT podaj nazwę'); continue; }
      if (c.eat('NOT', 'NULL')) { col.nn = true; if (c.eat('ENABLE')); continue; }
      if (c.eat('NOT', 'FOR', 'REPLICATION')) continue;
      if (c.eat('NULL')) { col.nn = false; col.nullOk = true; continue; }
      if (c.is('PRIMARY')) {
        c.i++; if (!c.eat('KEY')) { err(t, 'Po PRIMARY oczekiwano KEY'); if (c.p && lev(String(c.p.u), 'KEY') <= 2) c.i++; }
        if (T.pk.length && !(T.pk.length === 1 && key(T.pk[0]) === key(col.name))) err(t, `Tabela ${T.name} ma już klucz główny (${T.pk.join(', ')}). Dla klucza złożonego użyj PRIMARY KEY (a, b)`);
        else { T.pk = [col.name]; T.pkInline = true; }
        col.nn = true; skipIdxOpts(c); continue;
      }
      if (c.eat('UNIQUE')) { c.eat('KEY'); T.uniques.push({ name: cname, cols: [col.name], inline: true }); skipIdxOpts(c); continue; }
      if (c.eat('KEY')) continue;
      if (c.eat('AUTO_INCREMENT') || c.eat('AUTOINCREMENT')) { col.auto = true; continue; }
      if (c.eat('IDENTITY')) { col.auto = true; if (c.p?.v === '(') c.group(); continue; }
      if (c.eat('GENERATED')) {
        c.eat('ALWAYS') || (c.eat('BY', 'DEFAULT') && c.eat('ON', 'NULL'));
        if (c.eat('AS', 'IDENTITY')) { col.auto = true; col.nn = true; if (c.p?.v === '(') c.group(); for (;;) { if (c.eat('START', 'WITH') || c.eat('INCREMENT', 'BY') || c.eat('MINVALUE') || c.eat('MAXVALUE') || c.eat('CACHE')) { if (c.p?.v === '-') c.i++; c.i++; continue; } if (c.eat('NOMAXVALUE') || c.eat('NOMINVALUE') || c.eat('NOCACHE') || c.eat('CYCLE') || c.eat('NOCYCLE') || c.eat('ORDER') || c.eat('NOORDER') || c.eat('KEEP') || c.eat('NOKEEP') || c.eat('SCALE') || c.eat('NOSCALE')) continue; break; } continue; }
        if (c.is('AS')) continue;
        err(t, 'Oczekiwano GENERATED ALWAYS AS IDENTITY lub AS (wyrażenie)'); continue;
      }
      if (c.eat('AS')) { const g = c.group(); if (g) col.gen = g; else err(t, 'Po AS oczekiwano wyrażenia w nawiasie'); if (c.eat('STORED') || c.eat('PERSISTED')) col.stored = true; else c.eat('VIRTUAL'); continue; }
      if (c.eat('DEFAULT')) {
        const a = c.i;
        if (c.p?.v === '(') c.group();
        else {
          if (c.p?.v === '-' || c.p?.v === '+') c.i++;
          if (!c.p || (c.p.t === 'id' && COLKW.has(c.p.u) && c.p.u !== 'NULL')) { err(t, 'Po DEFAULT oczekiwano wartości'); continue; }
          if (c.eat('NEXT', 'VALUE', 'FOR')) { c.name(); col.auto = true; continue; }
          if (c.p.u === 'DATE' && c.at(1)?.t === 'str') c.i++;
          c.i++; while (c.p?.v === '.') c.i += 2;
          if (c.p?.v === '(') c.group();
        }
        while (c.p?.v === '::') { c.i++; c.name(); while (c.p?.t === 'id' && TYPE2.has(c.p.u)) c.i++; if (c.p?.v === '(') c.group(); }
        col.def = ts.slice(a, c.i); col.defText = text(col.def);
        if (/^nextval/i.test(col.defText)) { col.auto = true; col.def = null; }
        continue;
      }
      if (c.is('ON', 'UPDATE') || c.is('ON', 'DELETE')) { c.i += 2; const x = c.p; c.i++; if (c.p?.v === '(') c.group(); if (x && /^(CASCADE|RESTRICT|SET|NO)$/.test(x.u)) { err(t, 'ON DELETE/ON UPDATE musi stać po REFERENCES tabela(kolumna)'); if (/^(NULL|ACTION|DEFAULT)$/.test(c.p?.u)) c.i++; } continue; }
      if (c.eat('CHECK')) { c.eat('NOT', 'FOR', 'REPLICATION'); const g = c.group(); if (g) T.checks.push({ name: cname, ts: g, text: text(g), col: col.name }); else err(t, 'Po CHECK oczekiwano warunku w nawiasie'); c.eat('NOT', 'ENFORCED') || c.eat('ENFORCED') || c.eat('NO', 'INHERIT'); continue; }
      if (c.is('FOREIGN', 'KEY') && c.at(2)?.u === 'REFERENCES') { c.i += 2; continue; }
      if (c.eat('REFERENCES')) { const fk = refs(c, { name: cname, cols: [col.name], s: t.s, inline: true }); if (fk) T.fks.push(fk); continue; }
      if (c.eat('COMMENT')) { if (c.p?.t === 'str') col.desc = c.ts[c.i++].v; else err(t, "Po COMMENT oczekiwano tekstu w apostrofach"); continue; }
      if (c.eat('COLLATE') || c.eat('CHARSET') || c.eat('CHARACTER', 'SET') || c.eat('CHAR', 'SET') || c.eat('SRID') || c.eat('COLUMN_FORMAT') || c.eat('STORAGE')) { c.name() || c.i++; continue; }
      if (c.eat('AFTER')) { col.after = c.name()?.v; continue; }
      if (c.eat('FIRST')) { col.first = true; continue; }
      const b = c.i; skipIdxOpts(c); if (c.i > b) continue;
      if (c.any('ROWGUIDCOL', 'SPARSE', 'INVISIBLE', 'VISIBLE', 'HIDDEN', 'ENABLE', 'DISABLE', 'VIRTUAL', 'STORED', 'PERSISTED', 'ASC', 'DESC', 'BINARY', 'ASCII', 'UNICODE')) { c.i++; continue; }
      // brak przecinka: nowy wiersz wygląda jak kolejna kolumna / ograniczenie
      const nx = c.at(1);
      if (t.ls && more && ((isName(t) && nx?.t === 'id' && (TYPES.has(nx.u) || model.types.has(key(nx.v)))) || c.is('FOREIGN', 'KEY'))) { err({ s: c.last.e - 1, e: c.last.e }, `Brakuje przecinka przed „${t.v}”`); more(ts.slice(c.i)); break; }
      const s = t.t === 'id' ? suggest(t.v, COLKW) : null;
      err(t, `Nieoczekiwane „${src.slice(t.s, t.e)}” w definicji kolumny ${col.name}` + (s ? `. Czy chodziło o ${s}?` : ''));
      c.i++; if (c.i === i0) c.i++;
    }
    return col;
  }
  function addCol(T, col, at) {
    if (T.columns.some(x => key(x.name) === key(col.name))) { err(col, `Kolumna ${col.name} już istnieje w tabeli ${T.name}`); return false; }
    if (at === undefined) T.columns.push(col); else T.columns.splice(at, 0, col); return true;
  }
  function body(ts, T, open) {
    const list = items(ts);
    const one = (it, idx) => {
      if (!it.length) { if (it.comma) err(it.comma, 'Zbędny przecinek'); else if (idx > 0 && !open) err(list[idx - 1].comma, 'Zbędny przecinek przed )'); else if (!open && list.length === 1) err(T, `Tabela ${T.name} nie ma kolumn`); return; }
      const c = new Cur(it);
      if (c.is('LIKE')) { c.i++; const n = c.name(); const o = n && findT(n.v); if (o) for (const x of o.columns) addCol(T, { ...x }); return; }
      if (constraint(c, T)) {
        if (!c.end) { if (c.p.ls && (c.any('CONSTRAINT', 'FOREIGN', 'PRIMARY', 'UNIQUE', 'CHECK') || TYPES.has(c.at(1)?.u))) { err({ s: c.last.e - 1, e: c.last.e }, `Brakuje przecinka przed „${c.p.v}”`); one(it.slice(c.i), 0); } else err(c.p, `Nieoczekiwane „${c.p.v}”`); }
        return;
      }
      const col = column(it, T, rest => { pend.push(rest); });
      if (col) addCol(T, col);
      while (pend.length) one(pend.shift(), 0);
    };
    const pend = [];
    list.forEach(one);
  }
  const newTable = n => ({ name: n.v, schema: n.schema, s: n.s, e: n.e, columns: [], pk: [], fks: [], uniques: [], checks: [], desc: '' });

  /* --- generowanie DDL dla SQLite --- */
  const tr = ts => translate(ts, ctx);
  function ddl(T, as) {
    const parts = [], pk = T.pk.map(key), real = new Set(T.columns.map(c => key(c.name)));
    const okCols = l => l.every(x => real.has(key(x)));
    const single = pk.length === 1 && okCols(pk) ? T.columns.find(c => key(c.name) === pk[0]) : null;
    const rowid = single && (single.auto || (single.type.toUpperCase() === 'INTEGER' && ['sqlite', 'sql'].includes(dialect)));
    for (const c of T.columns) {
      let s = q(c.name);
      if (rowid && c === single) s += ' INTEGER PRIMARY KEY' + (c.auto ? ' AUTOINCREMENT' : '');
      else {
        const ty = sqliteType(c); if (ty) s += ' ' + ty;
        if ((c.nn || pk.includes(key(c.name))) && !c.auto) s += ' NOT NULL';
        if (c.gen) s += ` GENERATED ALWAYS AS (${tr(c.gen).sql}) ${c.stored ? 'STORED' : 'VIRTUAL'}`;
        else if (c.def && c.def.length) { const e = tr(c.def).sql; s += ` DEFAULT ${e.startsWith('(') ? e : '(' + e + ')'}`; }
      }
      const tc = typeClass(c.type), TY = (c.type || '').toUpperCase(), ln = /^(?:N?VARCHAR2?|N?CHAR|CHARACTER(?: VARYING)?)\s*\((\d+)/.exec(TY);
      if (dialect !== 'sqlite' && !(rowid && c === single) && !c.enumVals && !/\[/.test(TY)) {
        if (tc === 'liczba' && !/BOOL|^BIT/.test(TY)) s += ` CONSTRAINT ${q(`typ|${c.name}|${c.type}`)} CHECK (typeof(${q(c.name)}) IN ('integer', 'real', 'null'))`;
        else if (tc === 'data' && !/^TIME\b/.test(TY)) s += ` CONSTRAINT ${q(`typ|${c.name}|${c.type}`)} CHECK (${q(c.name)} IS NULL OR ${q(c.name)} GLOB '*[0-9]*'${dialect === 'mssql' ? '' : ` OR lower(${q(c.name)}) IN ('now', 'today', 'tomorrow', 'yesterday', 'infinity', '-infinity', 'epoch', 'allballs')`})`;
        else if (ln) s += ` CONSTRAINT ${q(`len|${c.name}|${ln[1]}`)} CHECK (length(${q(c.name)}) <= ${ln[1]})`;
      }
      if (c.enumVals?.length && !c.isSet) s += ` CONSTRAINT ${q(`enum|${c.name}|${c.enumVals.join(', ')}`)} CHECK (${q(c.name)} IN (${c.enumVals.map(lit).join(', ')}))`;
      parts.push(s);
    }
    if (pk.length && !rowid && okCols(pk)) parts.push(`PRIMARY KEY (${T.pk.map(q).join(', ')})`);
    for (const u of T.uniques) if (okCols(u.cols)) parts.push(`UNIQUE (${u.cols.map(q).join(', ')})`);
    for (const c of T.checks) if (c.ts?.length) parts.push(`${c.name ? 'CONSTRAINT ' + q(c.name) + ' ' : ''}CHECK (${tr(c.ts).sql})`);
    for (const f of T.fks) if (!f.bad && okCols(f.cols)) {
      const R = key(f.table) === key(T.name) ? T : findT(f.table); const rc = f.refCols || R?.pk || [];
      parts.push(`FOREIGN KEY (${f.cols.map(q).join(', ')}) REFERENCES ${q(R?.name || f.table)}${rc.length ? ` (${rc.map(x => q(R?.columns.find(y => key(y.name) === key(x))?.name || x)).join(', ')})` : ''}` + (f.onDelete ? ' ON DELETE ' + f.onDelete : '') + (f.onUpdate ? ' ON UPDATE ' + f.onUpdate : '') + (f.defer ? ' ' + f.defer : ''));
    }
    return `CREATE TABLE ${q(as || T.name)} (\n  ${parts.join(',\n  ')}\n)`;
  }
  const idxSql = ix => ix.sql || `CREATE ${ix.unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${q(ix.name)} ON ${q(ix.table)} (${ix.cols.map(q).join(', ')})`;
  const autoSql = T => { const c = T.columns.find(c => c.auto && !c.gen); return c && !(T.pk.length === 1 && key(T.pk[0]) === key(c.name)) ? [`CREATE TRIGGER IF NOT EXISTS ${q('__auto_' + T.name)} AFTER INSERT ON ${q(T.name)} WHEN NEW.${q(c.name)} IS NULL BEGIN UPDATE ${q(T.name)} SET ${q(c.name)} = (SELECT coalesce(max(${q(c.name)}), 0) + 1 FROM ${q(T.name)}) WHERE rowid = NEW.rowid; END`] : []; };
  const idxOf = T => model.indexes.filter(x => key(x.table) === key(T.name) && !x.bad);

  function checkTable(T) {
    const has = (X, n) => X.columns.find(c => key(c.name) === key(n));
    const names = X => X.columns.map(c => c.name);
    for (const [i, n] of T.pk.entries()) if (!has(T, n)) err(T.pkTok?.[i] || T, `Klucz główny: brak kolumny ${n} w tabeli ${T.name}` + did(n, names(T)));
    for (const u of T.uniques) for (const [i, n] of u.cols.entries()) if (!has(T, n) && !u.checked) err(u.tok?.[i] || T, `UNIQUE: brak kolumny ${n} w tabeli ${T.name}` + did(n, names(T)));
    for (const u of T.uniques) u.checked = true;
    for (const f of T.fks) {
      if (f.checked) continue; f.checked = true;
      let bad = false; const at = { s: f.ts, e: f.te };
      f.cols.forEach((n, i) => { if (!has(T, n)) { bad = true; err(f.tok?.[i] || at, `Klucz obcy: brak kolumny ${n} w tabeli ${T.name}` + did(n, names(T))); } });
      const R = key(f.table) === key(T.name) ? T : findT(f.table);
      if (!R) {
        if (later.has(key(f.table)) && later.get(key(f.table)) > T.s) { if (!fkOff) err(at, `Tabela ${f.table} jest zdefiniowana dopiero niżej. Większość baz odrzuci tę kolejność`, 'warning'); f.checked = false; f.lateWarned = true; }
        else { err(at, `Klucz obcy wskazuje na tabelę ${f.table}, której nie ma` + did(f.table, allNames())); f.bad = true; }
        if (bad) f.bad = true; continue;
      }
      if (R.dynamic) continue;
      const rc = f.refCols || R.pk;
      if (!rc.length) { err(at, `Tabela ${R.name} nie ma klucza głównego, na który mógłby wskazać klucz obcy`); f.bad = true; continue; }
      if (rc.length !== f.cols.length) { err(at, `Klucz obcy ma ${f.cols.length} kol., a wskazuje na ${rc.length}`); f.bad = true; continue; }
      rc.forEach((n, i) => {
        const r = has(R, n); if (!r) { bad = true; err(f.refTok?.[i] || at, `Klucz obcy: brak kolumny ${n} w tabeli ${R.name}` + did(n, names(R))); return; }
        const l = has(T, f.cols[i]); if (!l) return;
        const a = typeClass(l.type), b = typeClass(r.type);
        if (a && b && a !== b) err(l, `Niezgodne typy klucza: ${T.name}.${l.name} (${l.type}) i ${R.name}.${r.name} (${r.type})`, 'warning');
        if (f.onDelete === 'SET NULL' && l.nn) err(l, `ON DELETE SET NULL, ale ${l.name} jest NOT NULL`, 'warning');
      });
      const set = rc.map(key).sort().join();
      if (!bad && R.pk.map(key).sort().join() !== set && !R.uniques.some(u => u.cols.map(key).sort().join() === set) && !model.indexes.some(x => x.unique && key(x.table) === key(R.name) && x.cols.map(key).sort().join() === set)) { err(at, `${R.name}(${rc.join(', ')}) nie jest kluczem głównym ani UNIQUE, więc klucz obcy nie zadziała`); bad = true; }
      if (bad) f.bad = true;
    }
  }

  function createTable(c, st) {
    const t0 = c.ts[0]; const ine = c.eat('IF', 'NOT', 'EXISTS');
    const n = c.name(); if (!n) { err(c.p || c.last, 'Po CREATE TABLE podaj nazwę tabeli'); return; }
    if (n.t.t === 'id' && RESERVED.has(n.v.toUpperCase())) err(n, `„${n.v}” to słowo zastrzeżone. Ujmij nazwę w cudzysłów albo ją zmień`);
    const home = x => key(x || 'dbo').replace('public', 'dbo'); if (findT(n.v) && home(findT(n.v).schema) !== home(n.schema)) { n.v = (n.schema || 'dbo') + '.' + n.v; n.schema = null; }
    if (findT(n.v) || model.views.has(key(n.v))) { if (!ine) err(n, `Tabela ${n.v} już istnieje`); return; }
    const T = newTable(n); T.stmtS = t0.s; T.stmtE = st.e;
    if (c.p?.v === '(' && c.at(1)?.u !== 'SELECT') {
      const g = c.group(); body(g, T, g.open);
    } else if (!c.is('AS') && c.p?.v !== '(' && !c.is('LIKE')) { err(n, `Tabela ${n.v}: oczekiwano listy kolumn w nawiasie`); }
    if (c.eat('LIKE')) { const o = c.name(); if (o && findT(o.v)) { T.columns = findT(o.v).columns.map(x => ({ ...x })); T.pk = [...findT(o.v).pk]; } }
    let as = null; const op0 = c.i;
    while (!c.end) { // opcje tabeli
      if (c.eat('COMMENT')) { if (c.p?.v === '=') c.i++; if (c.p?.t === 'str') T.desc = c.p.v; c.i++; continue; }
      if (c.is('AS') || (c.any('SELECT', 'WITH') && !T.columns.length)) { c.eat('AS'); as = c.ts.slice(c.i); break; }
      if (c.p?.v === '(') { c.group(); continue; }
      if (isName(c.p) && c.p.t === 'id' && !/^(ENGINE|DEFAULT|CHARSET|CHARACTER|SET|COLLATE|AUTO_INCREMENT|ROW_FORMAT|WITHOUT|ROWID|STRICT|ON|TABLESPACE|WITH|INHERITS|PARTITION|TEXTIMAGE_ON|COMMIT|PRESERVE|DELETE|ROWS|STORAGE|LOGGING|NOLOGGING|ORGANIZATION|KEY_BLOCK_SIZE|CHECKSUM|MAX_ROWS|MIN_ROWS|COMPRESS|NOCOMPRESS|SEGMENT|PCTFREE|PCTUSED|INITRANS|MAXTRANS|CACHE|NOCACHE|PARALLEL|NOPARALLEL|USING|AVG_ROW_LENGTH|PACK_KEYS|DATA|UNION|INSERT_METHOD|STATS_PERSISTENT|LOB|FILESTREAM_ON|NOT|LOGGED|SPLIT|DISTRIBUTED|SERVER|CONNECTION|ENCRYPTION|TYPE|READ|ENABLE|DISABLE|MONITORING)$/.test(c.p.u) && (c.p.ls || c.i === op0)) { err(c.p, `Nieoczekiwane „${c.p.v}” po definicji tabeli ${n.v}. Może brakuje średnika?`); break; }
      if (c.is('PARTITION')) break;
      c.i++; if (c.p?.v === '=') c.i += 2;
    }
    // opisy z komentarzy
    if (!T.desc) {
      const before = comments.filter(k => k.e <= t0.s && k.own); let d = [], edge = t0.s;
      for (let i = before.length - 1; i >= 0; i--) { const k = before[i]; const gap = src.slice(k.e, edge); if (/\S/.test(gap) || (gap.match(/\n/g) || []).length > 1) break; if (k.text && !/^[-=*_\s#]+$/.test(k.text)) d.unshift(k.text.replace(/^[-=*#\s]+|[-=*#\s]+$/g, '')); edge = k.s; if (k.block) break; }
      T.desc = d.join(' ').replace(/\s+/g, ' ').trim();
    }
    for (let i = 0; i < T.columns.length; i++) {
      const col = T.columns[i]; if (col.desc) continue;
      const eol = src.indexOf('\n', col.s), lim = eol < 0 ? src.length : eol;
      const k = comments.find(k => k.s > col.s && k.s < lim); if (k && !T.columns.some(o => o !== col && o.s > col.s && o.s < k.s)) col.desc = k.text.replace(/\s+/g, ' ');
    }
    model.tables.set(key(T.name), T);
    checkTable(T);
    if (as) { T.dynamic = true; const r = tr(as); const pre = `CREATE TABLE ${q(T.name)} AS `; ops.push({ s: st.s, e: st.e, kind: 'ddl', sql: pre + r.sql, map: r.map.map(([a, b]) => [a + pre.length, b]), inspect: T.name, label: `tabela ${T.name}` }); return; }
    if (T.columns.length) ops.push({ s: st.s, e: st.e, kind: 'ddl', sql: ddl(T), label: `tabela ${T.name}`, after: [...idxOf(T).map(idxSql), ...autoSql(T)] });
    if (T.columns.length && !T.pk.length) err(n, `Tabela ${T.name} nie ma klucza głównego`, 'info');
  }

  function rebuild(T, st, from, oldName) {
    const pairs = T.columns.filter(c => !c.gen).map(c => [c.name, from.has(c) ? from.get(c) : null]).filter(p => p[1] !== null);
    ops.push({ s: st.s, e: st.e, kind: 'rebuild', table: oldName || T.name, newName: T.name, tmp: '__nowa_' + T.name, create: ddl(T, '__nowa_' + T.name), pairs, after: [...idxOf(T).map(idxSql), ...autoSql(T)], label: `zmiana tabeli ${T.name}` });
  }
  function alterTable(c, st) {
    c.eat('IF', 'EXISTS'); c.eat('ONLY');
    const n = c.name(); if (!n) { err(c.p || c.last, 'Po ALTER TABLE podaj nazwę tabeli'); return; }
    const T = findT(n.v); if (!T && c.any('OWNER', 'ENABLE', 'REPLICA')) { skipped++; return; } if (!T) { err(n, `Nie ma tabeli ${n.v}` + did(n.v, allNames())); return; }
    if (c.end) { err(c.last, 'ALTER TABLE wymaga akcji, np. ADD, DROP COLUMN, RENAME TO'); return; }
    const from = new Map(T.columns.map(x => [x, x.name])), oldName = T.name; let changed = false, prev = null;
    const find = (x) => { const k = x && T.columns.find(y => key(y.name) === key(x.v)); if (x && !k) err(x, `Brak kolumny ${x.v} w tabeli ${T.name}` + did(x.v, T.columns.map(y => y.name))); return k; };
    const place = (col) => { if (col.first) return 0; if (col.after) { const i = T.columns.findIndex(y => key(y.name) === key(col.after)); if (i >= 0) return i + 1; } return undefined; };
    const renameCol = (o, nn) => {
      const old = o.name; const r = a => a.map(x => key(x) === key(old) ? nn : x);
      T.pk = r(T.pk); T.uniques.forEach(u => u.cols = r(u.cols)); T.fks.forEach(f => f.cols = r(f.cols)); idxOf(T).forEach(i => { i.cols = r(i.cols); i.sql = null; });
      T.checks.forEach(k => { k.ts = k.ts?.map(t => isName(t) && key(t.v) === key(old) ? { ...t, v: nn, u: nn.toUpperCase() } : t); });
      for (const X of model.tables.values()) for (const f of X.fks) if (key(f.table) === key(T.name) && f.refCols) f.refCols = r(f.refCols);
      o.name = nn;
    };
    const dropCon = (x, kind) => {
      const m = y => y.name && key(y.name) === key(x.v); let ok = false;
      for (const l of ['fks', 'uniques', 'checks']) { const b = T[l].length; T[l] = T[l].filter(y => !m(y)); if (T[l].length < b) ok = true; }
      for (const y of T.columns) if (y.defName && key(y.defName) === key(x.v)) { y.def = null; y.defText = ''; y.defName = null; ok = true; }
      if (T.pkName && key(T.pkName) === key(x.v)) { T.pk = []; ok = true; }
      if (!ok && kind === 'c') err(x, `Nie ma ograniczenia ${x.v} w tabeli ${T.name}`); return ok;
    };
    for (const it of items(c.ts.slice(c.i))) {
      if (!it.length) { err(it.comma || c.last, 'Zbędny przecinek'); continue; }
      const a = new Cur(it); a.eat('WITH', 'CHECK') || a.eat('WITH', 'NOCHECK');
      const isAct = a.any('ADD', 'DROP', 'RENAME', 'MODIFY', 'CHANGE', 'ALTER', 'CHECK', 'NOCHECK', 'ENGINE', 'COMMENT', 'OWNER', 'ENABLE', 'DISABLE', 'AUTO_INCREMENT', 'CONVERT', 'DEFAULT', 'SET', 'REPLICA', 'CLUSTER', 'VALIDATE', 'COLLATE', 'CHARSET', 'CHARACTER', 'REBUILD', 'SWITCH', 'ATTACH', 'DETACH', 'INHERIT', 'NO', 'FORCE');
      if (a.is('ADD') || (!isAct && prev === 'ADD')) {
        a.eat('ADD'); prev = 'ADD'; changed = true;
        if (a.p?.v === '(') { const save = a.i; const g = a.group(); for (const x of items(g)) { if (!x.length) continue; const cc = new Cur(x); if (!constraint(cc, T)) { const col = column(x, T); if (col) addCol(T, col); } } if (!g.length) a.i = save; continue; }
        if (!a.is('COLUMN') && constraint(a, T)) { if (!a.end) err(a.p, `Nieoczekiwane „${a.p.v}”`); continue; }
        a.eat('COLUMN'); a.eat('IF', 'NOT', 'EXISTS');
        if (a.end) { err(a.last, 'Po ADD podaj definicję kolumny'); continue; }
        const col = column(it.slice(a.i), T); if (col) { const k = comments.find(k => k.s > col.s && k.s < ((src.indexOf('\n', col.s) + 1 || src.length + 1) - 1)); if (k && !col.desc) col.desc = k.text; addCol(T, col, place(col)); }
        continue;
      }
      if (a.eat('DROP') || prev === 'DROPCOL' && !isAct) {
        prev = 'DROP'; changed = true;
        if (a.eat('PRIMARY', 'KEY')) { T.pk = []; continue; }
        if (a.is('FOREIGN', 'KEY') || a.is('CONSTRAINT') || a.is('CHECK')) { a.eat('FOREIGN', 'KEY') || a.i++; a.eat('IF', 'EXISTS'); const x = a.name(); x ? dropCon(x, 'c') : err(a.last, 'Podaj nazwę ograniczenia'); continue; }
        if (a.is('INDEX') || a.is('KEY')) { a.i++; const x = a.name(); if (x) { dropCon(x); model.indexes = model.indexes.filter(i => key(i.name) !== key(x.v)); } continue; }
        a.eat('COLUMN'); const ie = a.eat('IF', 'EXISTS'); prev = 'DROPCOL';
        let list = a.p?.v === '(' ? items(a.group()).map(x => x[0]) : [a.name()];
        for (const x of list) {
          if (!x) { err(a.last, 'Podaj nazwę kolumny'); continue; }
          if (ie && !T.columns.some(y => key(y.name) === key(x.v))) continue;
          const o = find(x); if (!o) continue;
          const dep = [...model.tables.values()].find(X => X.fks.some(f => key(f.table) === key(T.name) && (f.refCols || T.pk).some(y => key(y) === key(o.name)) && X !== T));
          if (dep && !a.is('CASCADE')) { err(x, `Nie można usunąć ${o.name}: wskazuje na nią klucz obcy z tabeli ${dep.name}`); continue; }
          if (dep) dep.fks = dep.fks.filter(f => key(f.table) !== key(T.name));
          T.columns = T.columns.filter(y => y !== o); const no = l => !l.some(y => key(y) === key(o.name));
          if (!no(T.pk)) T.pk = []; T.uniques = T.uniques.filter(u => no(u.cols)); T.fks = T.fks.filter(f => no(f.cols)); T.checks = T.checks.filter(k => key(k.col || '') !== key(o.name));
          model.indexes = model.indexes.filter(i => key(i.table) !== key(T.name) || no(i.cols));
        }
        continue;
      }
      if (a.eat('RENAME')) {
        prev = 'RENAME'; changed = true;
        if (a.eat('TO') || a.eat('AS')) { const x = a.name(); if (!x) { err(a.last, 'Podaj nową nazwę'); continue; } renameTable(T, x); continue; }
        if (a.eat('CONSTRAINT') || a.eat('INDEX') || a.eat('KEY')) continue;
        a.eat('COLUMN'); const o = find(a.name()); if (!a.eat('TO')) { err(a.p || a.last, 'Oczekiwano TO nowa_nazwa'); continue; } const nn = a.name(); if (o && nn) { if (T.columns.some(y => y !== o && key(y.name) === key(nn.v))) err(nn, `Kolumna ${nn.v} już istnieje w tabeli ${T.name}`); else renameCol(o, nn.v); } continue;
      }
      if (a.is('MODIFY') || a.is('CHANGE')) {
        const ch = a.is('CHANGE'); prev = 'MODIFY'; a.i++; a.eat('COLUMN'); changed = true;
        const wrap = a.p?.v === '(' ? items(a.group()) : [it.slice(a.i)];
        for (let x of wrap) {
          const o = find(x[0] && new Cur(x).name()); if (ch) x = x.slice(1); if (!x.length) { err(a.last, 'Podaj definicję kolumny'); continue; } if (!o) continue;
          const pkWas = T.pk; if (T.pk.some(y => key(y) === key(o.name))) T.pk = [];
          const col = column(x, T); if (pkWas.length) T.pk = pkWas; if (!col) continue;
          if (key(col.name) !== key(o.name)) renameCol(o, col.name);
          Object.assign(o, { type: col.type, typeName: col.typeName, nn: col.nn, auto: col.auto, def: col.def, defText: col.defText, enumVals: col.enumVals, desc: col.desc || o.desc, name: col.name });
          const at = place(col); if (at !== undefined) { T.columns = T.columns.filter(y => y !== o); T.columns.splice(col.first ? 0 : T.columns.findIndex(y => key(y.name) === key(col.after)) + 1, 0, o); }
        }
        continue;
      }
      if (a.eat('ALTER')) {
        prev = 'ALTER'; a.eat('COLUMN'); const i0 = a.i, o = find(a.name()); if (!o) continue; changed = true;
        if (a.eat('SET', 'DEFAULT')) { o.def = it.slice(a.i); o.defText = text(o.def); }
        else if (a.eat('DROP', 'DEFAULT')) { o.def = null; o.defText = ''; }
        else if (a.eat('SET', 'NOT', 'NULL')) o.nn = true;
        else if (a.eat('DROP', 'NOT', 'NULL')) o.nn = false;
        else if (a.is('ADD', 'GENERATED')) o.auto = true;
        else {
          let x = it.slice(i0); if (a.eat('SET', 'DATA', 'TYPE') || a.eat('TYPE')) { let e = a.i; while (it[e] && it[e].u !== 'USING') e++; x = [it[i0], ...it.slice(a.i, e)]; }
          const d = column(x, { ...T, pk: [], uniques: [], fks: [], checks: [] }); if (d) { o.type = d.type; o.typeName = d.typeName; if (dialect !== 'postgres') o.nn = d.nn; }
        }
        continue;
      }
      if (a.eat('COMMENT')) { if (a.p?.v === '=') a.i++; if (a.p?.t === 'str') T.desc = a.p.v; continue; }
      if (!isAct) err(a.p, `Nieznana akcja ALTER TABLE: „${a.p.v}”` + did(a.p.v, ['ADD', 'DROP', 'RENAME', 'MODIFY', 'CHANGE', 'ALTER']));
    }
    if (changed) { checkTable(T); if (T.columns.length) rebuild(T, st, from, oldName); }
  }
  function renameTable(T, x) {
    if (findT(x.v) && findT(x.v) !== T) { err(x, `Tabela ${x.v} już istnieje`); return; }
    const old = T.name; model.tables = new Map([...model.tables].map(([k, v]) => v === T ? [key(x.v), v] : [k, v])); T.name = x.v;
    for (const X of model.tables.values()) for (const f of X.fks) if (key(f.table) === key(old)) f.table = x.v;
    for (const v of model.views.values()) v.deps = v.deps.map(x => key(x) === key(old) ? T.name : x);
    for (const i of model.indexes) if (key(i.table) === key(old)) { i.table = x.v; i.sql = null; }
  }
  const passthrough = (st, kind, label, ts = st.toks, extra) => {
    const aliases = new Set(); ts.forEach((t, i) => { if (isName(t) && isName(ts[i - 1]) && ts[i - 1].t && !COLKW.has(ts[i - 1].u) && !['FROM', 'JOIN', 'INTO', 'UPDATE', 'TABLE', 'SELECT', 'BY', 'AND', 'OR', 'ON', 'WHERE', 'SET', 'DISTINCT', 'WHEN', 'THEN', 'ELSE', 'CASE', 'VIEW', 'HAVING', 'IN'].includes(ts[i - 1].u) || (isName(t) && ts[i - 1]?.u === 'AS')) aliases.add(key(t.v)); });
    const r = translate(ts, { ...ctx, aliases, query: true }); ops.push({ s: st.s, e: st.e, kind, sql: r.sql, map: r.map, label, ...extra });
  };
  const deps = ts => { const out = new Set(); ts.forEach((t, i) => { if (/^(FROM|JOIN)$/.test(t.u) || (t.v === ',' && 0)) { const c = new Cur(ts, i + 1); const n = c.name(); if (n && (findT(n.v) || model.views.has(key(n.v)))) out.add((findT(n.v) || model.views.get(key(n.v))).name); } }); return [...out]; };

  // zapisy INSERT/UPDATE/DELETE, których SQLite nie zna wprost
  function dml(f, ts, n) {
    const K = (v, s) => v.split(' ').map(x => mk(x, s, /^\w/.test(x) ? 'id' : 'op')); const top = (w, from = 0) => { let d = 0; for (let i = 0; i < ts.length; i++) { const t = ts[i]; if (t.t === 'op') { if (t.v === '(') d++; if (t.v === ')') d--; } if (i >= from && !d && t.t === 'id' && w.includes(t.u)) return i; } return -1; }; const P = ts[0].s;
    if (f === 'INSERT' || f === 'REPLACE') {
      const T = n && findT(n.v), a = ts.findIndex(t => t.s === n?.t.s && t.v === n?.t.v) + 1; let vi = top(['VALUES', 'VALUE']);
      if (ts[a]?.u === 'SET') { let e = top(['ON'], a); if (e < 0) e = ts.length; const it = items(ts.slice(a + 1, e)).filter(x => x.length > 2); ts = [...ts.slice(0, a), ...K('(', P), ...it.flatMap((x, i) => [...(i ? K(',', P) : []), x[0]]), ...K(') VALUES (', P), ...it.flatMap((x, i) => [...(i ? K(',', P) : []), ...x.slice(2)]), ...K(')', P), ...ts.slice(e)]; vi = top(['VALUES']); }
      if (vi >= 0 && T && ts.slice(vi).some((t, i, l) => t.u === 'DEFAULT' && t.t === 'id' && [',', '('].includes(l[i - 1]?.v))) { const cl = ts[a]?.v === '(' ? new Cur(ts, a).group().filter(isName).map(x => x.v) : T.columns.map(x => x.name); let d = 0, k = 0; ts = ts.flatMap((t, i) => { if (i <= vi || t.t === 'op') { if (i > vi) { if (t.v === '(' && ++d === 1) k = 0; if (t.v === ')') d--; if (t.v === ',' && d === 1) k++; } return [t]; } if (d !== 1 || t.u !== 'DEFAULT' || t.t !== 'id') return [t]; const o = T.columns.find(x => key(x.name) === key(cl[k] || '')); return o?.def?.length ? [...K('(', t.s), ...o.def.map(x => ({ ...x, s: t.s })), ...K(')', t.s)] : K('NULL', t.s); }); }
      const od = ts.findIndex((t, i) => t.u === 'ON' && ts[i + 1]?.u === 'DUPLICATE'); if (od > 0) { const s = ts[od].s, tail = ts.slice(od + 4), o2 = []; for (let i = 0; i < tail.length; i++) { if (tail[i].u === 'VALUES' && tail[i + 1]?.v === '(') { o2.push(mk('excluded', tail[i].s), mk('.', tail[i].s, 'op'), tail[i + 2]); i += 3; } else o2.push(tail[i]); } const sel = top(['SELECT']); ts = [...ts.slice(0, od), ...(sel >= 0 && top(['WHERE']) < 0 ? K('WHERE TRUE', s) : []), ...K('ON CONFLICT DO UPDATE SET', s), ...o2]; }
      return ts;
    }
    const wh = top(['WHERE']), W = wh > 0 ? ts.slice(wh + 1) : [], end = wh > 0 ? wh : ts.length, both = (on) => [...K('WHERE', P), ...(on.length ? [...K('(', P), ...on, ...K(')', P)] : []), ...(on.length && W.length ? K('AND', P) : []), ...(W.length ? [...K('(', P), ...W, ...K(')', P)] : [])];
    const outer = ts.some((t, i) => t.t === 'id' && /^(LEFT|RIGHT|FULL)$/.test(t.u) && /^(JOIN|OUTER)$/.test(ts[i + 1]?.u)); const tables = (l) => { // t [AS] a JOIN u b ON … -> [{ts, name, al, on}]
      const r = []; let d = 0, cur = { ts: [], on: [] }, on = false; const fl = () => { if (cur.ts.length) { const c = new Cur(cur.ts); const m = c.name(); c.eat('AS'); cur.name = m?.v; cur.tok = m; cur.al = isName(c.p) ? c.p.v : null; r.push(cur); } cur = { ts: [], on: [] }; on = false; };
      for (const t of l) { if (t.t === 'op') { if (t.v === '(') d++; if (t.v === ')') d--; } if (!d && t.t === 'id' && /^(JOIN|INNER|LEFT|RIGHT|FULL|OUTER|CROSS)$/.test(t.u) && !(on && /^(LEFT|RIGHT)$/.test(t.u) && l[l.indexOf(t) + 1]?.v === '(')) { if (t.u === 'JOIN') fl(); continue; } if (!d && t.v === ',' && t.t === 'op') { fl(); continue; } if (!d && t.u === 'ON' && t.t === 'id') { on = true; continue; } (on ? cur.on : cur.ts).push(t); } fl(); return r; };
    const isTgt = (x, n) => key(x.al || x.name || '') === key(n) || key(x.name || '') === key(n);
    if (f === 'UPDATE') {
      const se = top(['SET']); if (se < 0) return ts; const fr = top(['FROM'], se); let L = tables(ts.slice(1, se)); if (!L) return ts; let tg = L[0], oth = L.slice(1); const sets = ts.slice(se + 1, fr > 0 ? fr : end);
      const strip = l => items(l).flatMap((x, i) => { let y = x; while (y[1]?.v === '.' && isName(y[2])) y = y.slice(2); return [...(i ? K(',', P) : []), ...y]; });
      if (outer) { const src = fr > 0 ? ts.slice(fr + 1, end) : ts.slice(1, se), F = tables(src), tt = (fr > 0 && F.find(x => isTgt(x, tg.al || tg.name || ''))) || F[0]; return [ts[0], tt.tok.t, ...K('AS __cel SET', P), ...strip(sets), ...K('FROM', P), ...src, ...K('WHERE __cel . rowid =', P), mk(tt.al || tt.name, P, 'qid'), ...K('. rowid', P), ...(W.length ? [...K('AND (', P), ...W, ...K(')', P)] : [])]; }
      if (fr > 0) { const F = tables(ts.slice(fr + 1, end)); if (!F) return ts; const k = F.findIndex(x => isTgt(x, tg.al || tg.name || '')); if (k >= 0) { tg = F[k]; oth = F.filter((_, i) => i !== k); } else if (dialect !== 'mssql') return [...ts.slice(0, se + 1), ...strip(sets), ...ts.slice(fr)]; else oth = F; oth.on0 = tg.on; }
      if (!oth.length && fr < 0 && tg.al && ts[2]?.u !== 'AS') return [ts[0], tg.tok.t, ...K('AS', P), mk(tg.al, P, 'qid'), ...K('SET', P), ...strip(sets), ...ts.slice(end)];
      if (!oth.length) return [...ts.slice(0, se + 1), ...strip(sets), ...(fr > 0 ? ts.slice(end) : ts.slice(end))].map(t => t);
      const on = [...(oth.on0 || []), ...oth.flatMap((x, i) => [...(x.on.length && (i || oth.on0?.length) && on1(oth, i) ? K('AND', P) : []), ...x.on])];
      return [ts[0], tg.tok.t, ...(tg.al ? [...K('AS', P), mk(tg.al, P, 'qid')] : []), ...K('SET', P), ...strip(sets), ...K('FROM', P), ...oth.flatMap((x, i) => [...(i ? K(',', P) : []), ...x.ts]), ...(on.length || W.length ? both(on) : [])];
    }
    if (f === 'DELETE') {
      let nm = null, src = null; const us = top(['USING']), fr = top(['FROM'], 0), orig = ts; if (us > 0) { src = [...ts.slice(fr + 1, us), ...K(',', P), ...ts.slice(us + 1, end)]; const c = new Cur(ts, fr + 1); const m = c.name(); c.eat('AS'); nm = isName(c.p) && c.i < us ? c.p.v : m?.v; }
      else { const f2 = top(['FROM'], fr + 1); if (f2 > 0) { nm = ts[fr + 1]?.v; src = ts.slice(f2 + 1, end); } } if (!src && fr > 0) { const F = tables(ts.slice(fr + 1, end)); if (F?.length === 1 && F[0].al) return [ts[0], ts[fr], F[0].tok.t, ...K('AS', P), mk(F[0].al, P, 'qid'), ...ts.slice(end)]; } if (!src || !nm) return orig; const F = tables(src); const tg = F?.find(x => isTgt(x, nm)); if (!tg) return orig; const r = q(tg.al || tg.name);
      return [ts[0], ...K('FROM', P), { ...tg.tok.t, v: tg.name }, ...K('WHERE rowid IN ( SELECT', P), mk(tg.al || tg.name, P, 'qid'), ...K('. rowid FROM', P), ...src, ...ts.slice(end), ...K(')', P)];
    }
    return ts;
  }
  const on1 = (l, i) => (l.on0?.length > 0) || l.slice(0, i).some(x => x.on.length);
  const FIRST = 'SELECT INSERT UPDATE DELETE CREATE ALTER DROP WITH TRUNCATE REPLACE VALUES PRAGMA EXPLAIN BEGIN COMMIT ROLLBACK SAVEPOINT RELEASE START USE SET GRANT REVOKE COMMENT SHOW DESCRIBE DESC ANALYZE MERGE CALL EXEC EXECUTE DECLARE PRINT IF WHILE LOCK UNLOCK RENAME VACUUM REINDEX END DO COPY PURGE RETURN ATTACH DETACH'.split(' ');
  for (const st of stmts) {
    const ts = st.toks, c = new Cur(ts), f = ts[0].u;
    if (ts[0].t !== 'id' && ts[0].v !== '(') { err(ts[0], `Nieoczekiwane „${src.slice(ts[0].s, ts[0].e).slice(0, 30)}” na początku polecenia`); continue; }
    if (f === 'CREATE') {
      c.i = 1; const rt = isRoutine(ts); const repl = c.eat('OR', 'REPLACE') || c.eat('OR', 'ALTER');
      if (rt) { if (rt === 'TRIGGER' && !ts.some(t => t.u === 'EXECUTE')) ops.push({ s: st.s, e: st.e, kind: 'trigger', sql: (() => { const r = tr(ts); st.map = r.map; return r.sql; })(), map: st.map, label: 'wyzwalacz' }); else { skipped++; err(ts[0], `${rt === 'FUNCTION' ? 'Funkcja' : 'Procedura'} jest pomijana: podgląd nie wykonuje kodu proceduralnego`, 'info'); } continue; }
      while (c.any('TEMP', 'TEMPORARY', 'GLOBAL', 'LOCAL', 'UNLOGGED', 'MATERIALIZED', 'EXTERNAL', 'PRIVATE', 'FORCE', 'NOFORCE')) c.i++;
      if (c.eat('TABLE')) { createTable(c, st); continue; }
      let vi = c.i; while (ts[vi] && vi < c.i + 14 && ts[vi].u !== 'VIEW' && !['TABLE', 'INDEX', 'AS'].includes(ts[vi].u)) vi++;
      if (ts[vi]?.u === 'VIEW') {
        c.i = vi + 1; const ine = c.eat('IF', 'NOT', 'EXISTS'); const n = c.name(); if (!n) { err(c.p || c.last, 'Po CREATE VIEW podaj nazwę widoku'); continue; }
        if (findT(n.v) || (model.views.has(key(n.v)) && !repl)) { if (!ine) err(n, `${n.v} już istnieje`); continue; }
        const cl = c.p?.v === '(' ? cols(c) : null; while (c.p && !c.is('AS')) c.i++;
        if (!c.eat('AS') || c.end) { err(c.last, 'Po nazwie widoku oczekiwano AS SELECT …'); continue; }
        let b = ts.slice(c.i); const w = b.findIndex((t, i) => t.u === 'WITH' && /^(CHECK|CASCADED|LOCAL|NO|DATA|READ)$/.test(b[i + 1]?.u)); if (w > 0) b = b.slice(0, w);
        const before = comments.filter(k => k.e <= ts[0].s && k.own).at(-1);
        const r = tr(b), pre = `CREATE VIEW ${q(n.v)}${cl ? ` (${cl.map(x => q(x.v)).join(', ')})` : ''} AS `;
        model.views.set(key(n.v), { name: n.v, s: n.s, e: n.e, stmtS: st.s, stmtE: st.e, view: true, deps: deps(b), columns: [], desc: before && /^\s*$/.test(src.slice(before.e, ts[0].s)) && (src.slice(before.e, ts[0].s).match(/\n/g) || []).length < 2 ? before.text : '' });
        ops.push({ s: st.s, e: st.e, kind: 'ddl', pre: repl ? [`DROP VIEW IF EXISTS ${q(n.v)}`] : null, sql: pre + r.sql, map: r.map.map(([a, z]) => [a + pre.length, z]), inspect: n.v, label: `widok ${n.v}` }); continue;
      }
      const uq = c.eat('UNIQUE'); while (c.any('CLUSTERED', 'NONCLUSTERED', 'FULLTEXT', 'SPATIAL', 'BITMAP')) c.i++;
      if (c.eat('INDEX')) {
        c.eat('CONCURRENTLY'); const ine = c.eat('IF', 'NOT', 'EXISTS'); let n = c.is('ON') ? null : c.name(); if (c.eat('USING')) c.i++;
        if (!c.eat('ON')) { err(c.p || c.last, 'Oczekiwano ON tabela (kolumny)'); continue; } c.eat('ONLY');
        const tn = c.name(); if (!tn) { err(c.last, 'Podaj nazwę tabeli'); continue; } if (c.eat('USING')) c.i++;
        const a = c.i; const g = cols(c); if (!g?.length) { err(c.last, 'Podaj kolumny indeksu w nawiasie'); continue; }
        const T = findT(tn.v); if (!T) { err(tn, `Nie ma tabeli ${tn.v}` + did(tn.v, allNames())); continue; }
        const nm = n?.v || `idx_${T.name}_${g.map(x => x.v).join('_')}`;
        if (model.indexes.some(i => key(i.name) === key(nm))) { if (!ine) err(n || tn, `Indeks ${nm} już istnieje`); continue; }
        let bad = false; if (!T.dynamic) for (const x of g) if (!x.expr && !T.columns.some(y => key(y.name) === key(x.v))) { bad = true; err(x, `Indeks: brak kolumny ${x.v} w tabeli ${T.name}` + did(x.v, T.columns.map(y => y.name))); }
        const ix = { name: nm, table: T.name, cols: g.map(x => x.v), unique: uq, bad }; 
        const wh = ts.findIndex(t => t.u === 'WHERE' && t.t === 'id'); if (g.some(x => x.expr) || wh > 0) ix.sql = `CREATE ${uq ? 'UNIQUE ' : ''}INDEX ${q(nm)} ON ${q(T.name)} (${tr(ts.slice(a + 1, c.i - 1)).sql})` + (wh > 0 ? ' WHERE ' + tr(ts.slice(wh + 1)).sql : ''), ix.partial = wh > 0;
        model.indexes.push(ix); if (!bad) ops.push({ s: st.s, e: st.e, kind: 'ddl', sql: idxSql(ix), label: `indeks ${nm}` }); continue;
      }
      if (c.eat('TYPE') || c.eat('DOMAIN')) { const n = c.name(); if (n) { c.eat('AS'); model.types.set(key(n.v), { vals: c.is('ENUM') ? ts.slice(c.i).filter(t => t.t === 'str').map(t => t.v) : null }); } skipped++; continue; }
      if (c.any('DATABASE', 'SCHEMA', 'SEQUENCE', 'EXTENSION', 'ROLE', 'USER', 'LOGIN', 'POLICY', 'SYNONYM', 'RULE', 'TABLESPACE', 'STATISTICS', 'AGGREGATE', 'SERVER')) { skipped++; continue; }
      if (c.is('VIRTUAL', 'TABLE')) { passthrough(st, 'ddl', 'tabela wirtualna'); continue; }
      const t = c.p || ts[0]; err(t, c.p ? `Nieznany obiekt po CREATE: „${t.v}”` + did(t.v, ['TABLE', 'VIEW', 'INDEX', 'DATABASE', 'TRIGGER', 'PROCEDURE', 'FUNCTION', 'SCHEMA', 'UNIQUE']) : 'Po CREATE oczekiwano TABLE, VIEW, INDEX…'); continue;
    }
    if (f === 'ALTER') {
      c.i = 1; if (c.eat('TABLE')) { alterTable(c, st); continue; }
      if (c.end) err(ts[0], 'Po ALTER oczekiwano TABLE'); else if (c.p.t === 'id' && suggest(c.p.v, ['TABLE']) ) err(c.p, `Nieznany obiekt po ALTER: „${c.p.v}”. Czy chodziło o TABLE?`); else skipped++; continue;
    }
    if (f === 'DROP') {
      c.i = 1; c.eat('TEMPORARY'); const mv = c.eat('MATERIALIZED'); const k = c.p?.u; c.i++;
      if (k === 'TABLE' || k === 'VIEW') {
        const ie = c.eat('IF', 'EXISTS'); const store = k === 'TABLE' ? model.tables : model.views; const cas = ts.some(t => t.u === 'CASCADE' || t.u === 'CONSTRAINTS'); let any = false;
        for (;;) {
          const n = c.name(); if (!n) { if (!any) err(c.last, `Podaj nazwę do usunięcia`); break; } any = true; const o = store.get(key(n.v));
          if (!o) { if (!ie) err(n, `Nie ma ${k === 'TABLE' ? 'tabeli' : 'widoku'} ${n.v}` + did(n.v, [...store.values()].map(x => x.name))); }
          else {
            const dep = k === 'TABLE' && [...model.tables.values()].find(X => X !== o && X.fks.some(x => key(x.table) === key(o.name)));
            if (dep && !cas) { err(n, `Nie można usunąć ${o.name}: wskazuje na nią klucz obcy z tabeli ${dep.name}`); }
            else { store.delete(key(n.v)); model.indexes = model.indexes.filter(i => key(i.table) !== key(o.name)); if (dep) for (const X of model.tables.values()) { const b = X.fks.length; X.fks = X.fks.filter(x => key(x.table) !== key(o.name)); if (X.fks.length < b) rebuild(X, st, new Map(X.columns.map(y => [y, y.name]))); } ops.push({ s: st.s, e: st.e, kind: 'ddl', sql: `DROP ${k} IF EXISTS ${q(o.name)}`, label: `usunięcie ${o.name}` }); }
          }
          if (c.p?.v === ',') { c.i++; continue; } break;
        } continue;
      }
      if (k === 'INDEX') { c.eat('CONCURRENTLY'); const ie = c.eat('IF', 'EXISTS'); const n = c.name(); const o = n && model.indexes.find(i => key(i.name) === key(n.v)); if (!o) { if (!ie) err(n || c.last, n ? `Nie ma indeksu ${n.v}` : 'Podaj nazwę indeksu'); continue; } model.indexes = model.indexes.filter(i => i !== o); ops.push({ s: st.s, e: st.e, kind: 'ddl', sql: `DROP INDEX IF EXISTS ${q(o.name)}`, label: `usunięcie indeksu ${o.name}` }); continue; }
      if (k === 'TRIGGER') { ops.push({ s: st.s, e: st.e, kind: 'trigger', sql: tr(ts).sql, label: 'usunięcie wyzwalacza' }); continue; }
      if (!k) err(ts[0], 'Po DROP oczekiwano TABLE, VIEW, INDEX…'); else { const s = suggest(k, ['TABLE', 'VIEW', 'INDEX', 'DATABASE']); if (s) err(ts[1], `Nieznany obiekt po DROP: „${ts[1].v}”. Czy chodziło o ${s}?`); else skipped++; } continue;
    }
    if (f === 'RENAME') { c.i = 1; c.eat('TABLE'); const n = c.name(), T = n && findT(n.v); if (!T) { err(n || ts[0], n ? `Nie ma tabeli ${n.v}` : 'Podaj nazwę tabeli'); continue; } c.eat('TO'); const x = c.name(), old = T.name; if (x) { renameTable(T, x); rebuild(T, st, new Map(T.columns.map(y => [y, y.name])), old); } continue; }
    if (f === 'COMMENT') {
      c.i = 1; c.eat('ON'); const w = c.p?.u; c.i++; const p = []; while (isName(c.p) && !(c.is('IS') )) { p.push(c.p); c.i++; if (c.p?.v === '.') c.i++; else break; } c.eat('IS'); const v = c.p?.t === 'str' ? c.p.v : c.is('NULL') ? '' : null;
      if (v === null) { err(c.p || c.last, "Oczekiwano IS 'opis'"); continue; }
      if (w === 'TABLE' || w === 'VIEW') { const T = p.length && (findT(p.at(-1).v) || model.views.get(key(p.at(-1).v))); T ? T.desc = v : err(p.at(-1) || ts[0], `Nie ma tabeli ${p.at(-1)?.v ?? ''}`); }
      else if (w === 'COLUMN') { const T = p.length > 1 && findT(p.at(-2).v); const k = T && T.columns.find(x => key(x.name) === key(p.at(-1).v)); k ? k.desc = v : err(p.at(-1) || ts[0], T ? `Brak kolumny ${p.at(-1).v} w tabeli ${T.name}` : 'Nie ma takiej tabeli'); } continue;
    }
    if (f === 'TRUNCATE') { c.i = 1; c.eat('TABLE'); const n = c.name(); if (!n) { err(ts[0], 'Podaj nazwę tabeli'); continue; } ops.push({ s: st.s, e: st.e, kind: 'dml', sql: `DELETE FROM ${q(n.v)}`, map: [[12, n.s]], label: `opróżnienie ${n.v}` }); continue; }
    if (f === 'SHOW') { const w = ts[1]?.u; if (w === 'TABLES') ops.push({ s: st.s, e: st.e, kind: 'query', sql: "SELECT name AS tabela FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY 1", label: 'SHOW TABLES' }); else if (/COLUMNS|FIELDS/.test(w) && ts[3]) describe(st, ts[3]); else skipped++; continue; }
    if (f === 'DESCRIBE' || f === 'DESC') { if (ts[1]) describe(st, ts.at(-1)); else err(ts[0], 'Podaj nazwę tabeli'); continue; }
    if (f === 'BEGIN' || f === 'START') { saved = structuredClone(model); ops.push({ s: st.s, e: st.e, kind: 'tx', sql: 'BEGIN', label: 'BEGIN' }); continue; }
    if (f === 'SET' && /FOREIGN_KEY_CHECKS/i.test(ts.map(t => t.v).join(' '))) { const k = ts.findIndex((t, i) => /^(@@)?FOREIGN_KEY_CHECKS$/i.test(t.v) && ts[i + 1]?.v === '='), v = ts.slice(k + 1).find(t => t.v !== '='); fkOff = v?.v === '0' || v?.u === 'OFF'; ops.push({ s: st.s, e: st.e, kind: 'tx', sql: 'PRAGMA foreign_keys=' + (fkOff ? 'OFF' : 'ON'), label: 'SET' }); continue; }
    if (f === 'COPY' && st.copy !== undefined) {
      c.i = 1; const n = c.name(), T = n && findT(n.v); if (!T) { err(n || ts[0], n ? `Nie ma tabeli ${n.v}` : 'Podaj nazwę tabeli'); continue; } const cl = c.p?.v === '(' ? cols(c).map(x => x.v) : T.columns.map(x => x.name);
      if (ts.some(t => t.u === 'CSV' || t.u === 'BINARY')) { skipped++; err(ts[0], 'COPY w formacie CSV jest pomijane w podglądzie', 'info'); continue; }
      const un = v => v === '\\N' ? 'NULL' : lit(v.replace(/\\(.)/g, (_, x) => ({ n: '\n', t: '\t', r: '\r' })[x] ?? x)); const rows = st.copy.split(/\r?\n/).filter(l => l !== '').map(l => l.split('\t'));
      const bad = rows.find(r => r.length !== cl.length); if (bad) { err(ts[0], `COPY: wiersz ma ${bad.length} wartości, a kolumn jest ${cl.length}`); continue; }
      for (let i = 0; i < rows.length; i += 400) ops.push({ s: st.s, e: st.e, kind: 'dml', sql: `INSERT INTO ${q(T.name)} (${cl.map(q).join(', ')}) VALUES ${rows.slice(i, i + 400).map(r => '(' + r.map(un).join(', ') + ')').join(', ')}`, label: `COPY ${T.name}` }); continue;
    }
    if (f === 'COMMIT' || (f === 'END' && ts.length < 3)) { saved = null; ops.push({ s: st.s, e: st.e, kind: 'tx', sql: 'COMMIT', label: 'COMMIT' }); continue; }
    if (f === 'ROLLBACK') { if (ts.some(t => t.u === 'TO')) { passthrough(st, 'tx', 'ROLLBACK TO'); continue; } if (saved) { model = saved; saved = null; } ops.push({ s: st.s, e: st.e, kind: 'tx', sql: 'ROLLBACK', label: 'ROLLBACK' }); continue; }
    if (f === 'INSERT' || f === 'UPDATE' || f === 'DELETE' || f === 'REPLACE' || f === 'MERGE') {
      if (f === 'MERGE') { err(ts[0], 'MERGE nie jest wykonywane w podglądzie', 'info'); skipped++; continue; }
      c.i = 1; while (c.any('INTO', 'FROM', 'IGNORE', 'OR', 'REPLACE', 'LOW_PRIORITY') || (f === 'INSERT' && c.any('ABORT', 'FAIL', 'ROLLBACK'))) c.i++;
      const n = c.name(); let xs = ts;
      if (n && f === 'INSERT' && !c.is('INTO') && ts[1]?.u !== 'INTO' && !['IGNORE', 'OR'].includes(ts[1]?.u)) xs = [ts[0], { t: 'id', u: 'INTO', v: 'INTO', s: ts[1].s, e: ts[1].s }, ...ts.slice(1)];
      if (n && f === 'INSERT' && !findT(n.v) && !model.views.has(key(n.v))) { err(n, `Nie ma tabeli ${n.v}` + did(n.v, allNames())); continue; }
      if (f === 'DELETE' && ts[1]?.u !== 'FROM' && n) xs = [ts[0], { t: 'id', u: 'FROM', v: 'FROM', s: ts[1].s, e: ts[1].s }, ...ts.slice(1)];
      passthrough(st, 'dml', `${f} ${n?.v || ''}`.trim(), dml(f, xs, n)); continue;
    }
    if (['SELECT', 'WITH', 'VALUES', 'EXPLAIN', 'PRAGMA'].includes(f) || ts[0].v === '(') {
      if (ts.length === 1) { err(ts[0], `Niedokończone polecenie ${f}`); continue; }
      const into = f === 'SELECT' ? (() => { let d = 0; for (let i = 0; i < ts.length; i++) { if (ts[i].v === '(') d++; if (ts[i].v === ')') d--; if (!d && ts[i].t === 'id' && ts[i].u === 'FROM') return -1; if (!d && ts[i].t === 'id' && ts[i].u === 'INTO') return i; } return -1; })() : -1;
      if (into > 0 && isName(ts[into + 1])) { const ic = new Cur(ts, into + 1), n = ic.name(); if (findT(n.v)) { err(n, `Tabela ${n.v} już istnieje`); continue; } const T = newTable(n); T.dynamic = true; T.stmtS = st.s; T.stmtE = st.e; const r = tr([...ts.slice(0, into), ...ts.slice(ic.i)]), pre = `CREATE TABLE ${q(n.v)} AS `; model.tables.set(key(n.v), T); ops.push({ s: st.s, e: st.e, kind: 'ddl', sql: pre + r.sql, map: r.map.map(([a, z]) => [a + pre.length, z]), inspect: n.v, label: `tabela ${n.v}` }); continue; }
      const k = f === 'WITH' ? ts.find((t, i) => t.t === 'id' && /^(INSERT|UPDATE|DELETE)$/.test(t.u)) : null; passthrough(st, k ? 'dml' : 'query', text(ts.slice(0, 40)).slice(0, 90)); continue;
    }
    if (['SAVEPOINT', 'RELEASE', 'VACUUM', 'REINDEX', 'ANALYZE'].includes(f)) { passthrough(st, 'tx', f); continue; }
    if (FIRST.includes(f)) { skipped++; if (['CALL', 'EXEC', 'EXECUTE', 'DECLARE', 'IF', 'WHILE', 'DO'].includes(f)) err(ts[0], `${f} jest pomijane: podgląd nie wykonuje kodu proceduralnego`, 'info'); continue; }
    err(ts[0], `Nieznane polecenie „${ts[0].v}”` + did(ts[0].v, FIRST));
  }
  function describe(st, t) { ops.push({ s: st.s, e: st.e, kind: 'query', sql: `SELECT name AS kolumna, type AS typ, CASE WHEN "notnull" THEN 'NIE' ELSE 'TAK' END AS "null", dflt_value AS "domyślna", CASE WHEN pk THEN 'PK' ELSE '' END AS klucz FROM pragma_table_info(${lit(t.v)})`, label: `opis tabeli ${t.v}` }); if (!findT(t.v) && !model.views.has(key(t.v))) err(t, `Nie ma tabeli ${t.v}` + did(t.v, allNames())); }

  // Klucze do tabel zdefiniowanych niżej: sprawdź po całości
  for (const T of model.tables.values()) for (const f of T.fks) if (f.lateWarned && findT(f.table)) f.lateWarned = false, checkTable(T);

  /* --- model dla diagramu --- */
  const seen = new Set(); const uniqDiags = diags.filter(d => { const k = d.s + '|' + d.msg; if (seen.has(k)) return false; seen.add(k); return true; });
  const rels = [], tables = [];
  for (const T of model.tables.values()) {
    const pk = new Set(T.pk.map(key)), fkc = new Set(T.fks.flatMap(f => f.cols.map(key))), uq = new Set([...T.uniques, ...model.indexes.filter(i => i.unique && !i.partial && key(i.table) === key(T.name))].filter(u => u.cols.length === 1).map(u => key(u.cols[0])));
    const dup = new Set(); tables.push({
      id: key(T.name), name: T.name, schema: T.schema, desc: T.desc, s: T.s, e: T.e, stmtS: T.stmtS, stmtE: T.stmtE, dynamic: !!T.dynamic,
      columns: T.columns.map(c => ({ name: c.name, type: c.type, desc: c.desc, s: c.s, e: c.e, pk: pk.has(key(c.name)), fk: fkc.has(key(c.name)), nn: c.nn || pk.has(key(c.name)), uq: uq.has(key(c.name)), auto: c.auto, def: c.defText || '', gen: !!c.gen, enumVals: c.enumVals })),
      notes: [...T.uniques.filter(u => u.cols.length > 1).map(u => `unique (${u.cols.join(', ')})`), ...T.checks.map(k => `check (${k.text})`), ...model.indexes.filter(i => key(i.table) === key(T.name)).map(i => `${i.unique ? 'unique ' : ''}index (${i.cols.join(', ')})`)].filter(x => !dup.has(x) && dup.add(x)),
    });
    for (const [i, f] of T.fks.entries()) {
      const R = findT(f.table); if (!R) continue; const cs = f.cols.map(key).sort().join();
      const one = T.pk.map(key).sort().join() === cs || T.uniques.some(u => u.cols.map(key).sort().join() === cs) || model.indexes.some(x => x.unique && !x.partial && key(x.table) === key(T.name) && x.cols.map(key).sort().join() === cs);
      const nn = f.cols.every(n => { const c = T.columns.find(x => key(x.name) === key(n)); return c && (c.nn || pk.has(key(n))); });
      rels.push({ id: `${key(T.name)}#${i}`, child: key(T.name), parent: key(R.name), childCols: f.cols, parentCols: f.refCols || R.pk, one, required: nn, onDelete: f.onDelete, onUpdate: f.onUpdate, name: f.name, bad: !!f.bad, s: f.s, e: f.te });
    }
  }
  const views = [...model.views.values()].map(v => ({ id: key(v.name), name: v.name, desc: v.desc, view: true, s: v.s, e: v.e, stmtS: v.stmtS, stmtE: v.stmtE, columns: [], notes: [] }));
  for (const v of model.views.values()) for (const d of v.deps) if (findT(d) || model.views.has(key(d))) rels.push({ id: `${key(v.name)}~${key(d)}`, use: true, child: key(v.name), parent: key(d), childCols: [], parentCols: [] });
  return { dialect, diags: uniqDiags.sort((a, b) => a.s - b.s), ops, tables, views, rels, skipped, statements: stmts.length, stmts: stmts.map(s => ({ s: s.s, e: s.e, term: s.term, first: s.toks[0].u })), raw: model };
}
