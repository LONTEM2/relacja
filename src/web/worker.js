import initSqlJs from 'sql.js/dist/sql-wasm-browser.js';
import wasm from 'sql.js/dist/sql-wasm-browser.wasm';
import { Engine } from './exec.js';
let last = null;
const ready = initSqlJs({ wasmBinary: wasm }).then(SQL => new Engine(SQL));
self.onmessage = async ({ data: m }) => {
  const en = await ready;
  try {
    let r;
    if (m.type === 'compile') r = en.compile(m.ops, m.tables, (op, res) => self.postMessage({ id: m.id, step: [op.s, op.e], res: res && res !== last ? (last = res) : null }));
    else if (m.type === 'adhoc') r = en.adhoc(m.ops);
    else if (m.type === 'export') r = { bytes: en.export() };
    self.postMessage({ id: m.id, ...r });
  } catch (e) { self.postMessage({ id: m.id, fatal: String(e.message || e) }); }
};
