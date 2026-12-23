// Zrzuty ekranu do README: node test/shots.mjs <katalog danych> <katalog wyjściowy>
import { launch } from './ui.mjs';
const [, , data, out] = process.argv; const { page, close } = await launch({ port: 9345, data: data + '/shots' + Date.now() });
try {
  await page.waitForTimeout(1500); await page.screenshot({ path: out + '/relacja.png' });
  await page.keyboard.press('F1'); await page.keyboard.type('klucz obcy'); await page.waitForTimeout(400); await page.screenshot({ path: out + '/dokumentacja.png' });
} finally { await close(); }
