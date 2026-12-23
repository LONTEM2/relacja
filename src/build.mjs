import { build } from 'esbuild'; import fs from 'node:fs';
const o = { bundle: true, minify: true, write: false, format: 'iife', target: 'chrome110', legalComments: 'none', charset: 'utf8' };
const w = (await build({ ...o, entryPoints: ['web/worker.js'], loader: { '.wasm': 'binary' }, external: ['fs', 'path', 'crypto'] })).outputFiles[0].text;
const virt = { name: 'virt', setup(b) { b.onResolve({ filter: /^(sql|elk)-worker-src$/ }, a => ({ path: a.path, namespace: 'v' })); b.onLoad({ filter: /.*/, namespace: 'v' }, a => ({ contents: a.path[0] === 's' ? w : fs.readFileSync('node_modules/elkjs/lib/elk-worker.min.js', 'utf8'), loader: 'text' })); } };
const js = (await build({ ...o, entryPoints: ['web/app.js'], plugins: [virt], external: ['web-worker'] })).outputFiles[0].text;
const css = (await build({ ...o, entryPoints: ['web/app.css'], loader: { '.woff2': 'dataurl' } })).outputFiles[0].text;
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', fs.readFileSync('web/index.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')));
console.log('dist/index.html', (fs.statSync('dist/index.html').size / 1e6).toFixed(2), 'MB');
