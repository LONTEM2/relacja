import { launch } from './ui.mjs'; const S = process.argv[2]; const t0 = Date.now();
const { page, errs, close } = await launch({ data: S + '/data1' }); try {
const shot = n => page.screenshot({ path: `${S}/${n}.png` }); const info = () => page.evaluate(() => __relacja.dbs().map(d => [d.name, d.model.tables.length, d.diags.map(x => x.msg), d.exec?.results.length, d.exec?.ms]));
console.log(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), JSON.stringify(await info())); await shot('1');
await page.keyboard.press('Control+b'); await shot('2keys'); await page.keyboard.press('v'); await page.waitForTimeout(900); await shot('3split');
await page.keyboard.press('Control+t'); await page.waitForTimeout(300); await page.keyboard.type('CREATE TABLE autor (\nid INT PRIMARY KEY,\nimie VARCHR(20)\n', { delay: 8 }); await page.waitForTimeout(700); await shot('4typing'); console.log(JSON.stringify(await info()));
console.log('err', errs, Date.now() - t0); } finally { await close(); }
