// Λειτουργία χωρίς internet. Τα αρχεία της εφαρμογής έρχονται πρώτα από το δίκτυο (ώστε οι αλλαγές να φαίνονται
// αμέσως) και από την αποθήκη μόνο όταν δεν υπάρχει σύνδεση. Ο φάκελος vendor/ (Python, επεξεργαστής) πρώτα από την
// αποθήκη: όταν αλλάζει, αλλάζει και το VENDOR.
const VENDOR = 'pyodide-314.0.8-1';
const PREFIX = 'glossa-online-';              // κοινό origin με τις άλλες σελίδες στο github.io: μόνο δικά μας ονόματα
const APP_CACHE = PREFIX + 'app', VENDOR_CACHE = PREFIX + VENDOR;
const APP = ['./', 'css/style.css', 'sketch.html', 'flow.html', 'watch.html', 'js/watch.js', 'js/watch-page.js', 'js/watch-window.js', 'css/watch.css', 'js/dom.js', 'css/flow.css', 'js/flow-page.js', 'js/flow-window.js', 'css/sketch.css', 'js/sketch.js', 'js/sketch-model.js', 'js/sketch-fill.js', 'js/pdf.js', 'js/download.js', 'data/sketch-icons.json', 'js/app.js', 'js/editor.js', 'js/files.js', 'js/flow.js', 'js/fonts.js', 'js/print.js', 'js/lab.js', 'js/share.js', 'js/manual.js', 'js/language.js', 'js/panels.js', 'js/worker.js',
  'data/language.json', 'data/manual.json', 'py/files.json', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-animated.svg', 'icons/icon-192.png',
  ...['new', 'open', 'save', 'check', 'step', 'stop', 'play', 'sun', 'moon', 'manual', 'flowchart', 'print', 'examples', 'sketch', 'algolab', 'share'].map(n => `icons/${n}.svg`)];
const LIBS = ['vendor/codemirror.js', ...['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'].map(n => 'vendor/pyodide/' + n)];

self.addEventListener('install', e => e.waitUntil((async () => {
  const py = (await (await fetch('py/files.json', {cache: 'no-cache'})).json()).map(n => 'py/' + n);
  const examples = (await (await fetch('data/language.json', {cache: 'no-cache'})).json()).examples.map(x => 'examples/' + x.file);
  await (await caches.open(APP_CACHE)).addAll([...APP, ...py, ...examples].map(u => new Request(u, {cache: 'no-cache'})));
  await (await caches.open(VENDOR_CACHE)).addAll(LIBS);
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== APP_CACHE && k !== VENDOR_CACHE) await caches.delete(k);
  // αρχεία που δεν υπάρχουν πια στην εφαρμογή (ο βοηθός, 28/12/2026) δεν μένουν στην αποθήκη
  const app = await caches.open(APP_CACHE);
  for (const r of await app.keys()) if (/\/(mentor[^/]*\.(html|js|svg)|owl\.js|providers\.js)$/.test(new URL(r.url).pathname)) await app.delete(r);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const {request} = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const vendor = request.url.includes('/vendor/');
    const cache = await caches.open(vendor ? VENDOR_CACHE : APP_CACHE);
    if (vendor) { const hit = await cache.match(request); if (hit) return hit; }
    try {
      // Το GitHub Pages αφήνει τον browser να κρατά αρχεία 10 λεπτά: μετά από ενημέρωση θα έσμιγε νέα σελίδα με παλιό
      // κώδικα. Με no-cache ρωτά κάθε φορά αν άλλαξαν (αν όχι, δεν ξανακατεβαίνουν).
      const r = await fetch(request, vendor ? {} : {cache: 'no-cache'});
      if (r.ok) e.waitUntil(cache.put(request, r.clone()));
      if (vendor || !r.ok || r.redirected) return r;
      // το ίδιο ισχύει και για τη μνήμη της καρτέλας, που αλλιώς δίνει το παλιό αρχείο χωρίς να ρωτήσει εδώ
      const headers = new Headers(r.headers);
      headers.set('Cache-Control', 'no-cache');
      return new Response(r.body, {status: r.status, statusText: r.statusText, headers});
    } catch (err) {
      const hit = await cache.match(request, {ignoreSearch: true});
      if (hit) return hit;
      throw err;
    }
  })());
});
