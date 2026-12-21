// Keeps a copy of the app itself on the device so it opens without a connection. Account data is not stored here.
const V = 'app-3', FILES = ['./', 'index.html', 'app.css', 'privacy.html', 'manifest.webmanifest', 'vendor/supabase.js', ...['figtree', 'instrument-sans', 'dm-sans', 'nunito', 'outfit', 'antonio', 'lora', 'fraunces', 'playfair-display', 'caveat'].map(f => `vendor/${f}.woff2`), 'icons/icon.svg', 'js/privacy.js', ...['app', 'core', 'store', 'i18n', 'plan', 'demo', 'theme', 'config'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith((async () => {
    const net = fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(k => k.put(u.pathname, c)) } return r });
    const slow = new Promise(r => setTimeout(r, 2500)).then(cached);
    try { return await Promise.race([net, slow]) || await net } catch { return await cached() || Response.error() }
  })());
});
