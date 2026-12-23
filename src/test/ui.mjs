// Pomocnik: uruchamia prawdziwe Relacja.exe z izolowanym katalogiem danych i łączy się przez CDP.
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import path from 'node:path';
export async function launch({ port = 9333, data, exe = path.resolve(import.meta.dirname, '../../Relacja.exe') }) {
  const p = spawn(exe, [], { env: { ...process.env, RELACJA_DATA: data, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` } });
  let b; for (let i = 0; i < 60; i++) { try { b = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); break; } catch { await new Promise(r => setTimeout(r, 200)); } }
  if (!b) { p.kill(); throw new Error('brak połączenia z oknem'); }
  const page = b.contexts()[0].pages()[0]; const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'error' && errs.push(m.text())); page.setDefaultTimeout(6000);
  await page.waitForSelector('body.ready', { timeout: 20000 }).catch(async e => { await b.close().catch(() => { }); p.kill(); throw e; }); await page.waitForTimeout(700);
  return { p, b, page, errs, close: async () => { await b.close().catch(() => { }); p.kill(); } };
}
