import ELK from 'elkjs/lib/elk-api.js';
import src from 'elk-worker-src';
let elk;
export function elkLayout(g) {
  elk ??= new ELK({ workerFactory: () => new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))) });
  return elk.layout(g);
}
