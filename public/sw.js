// Działanie bez zasięgu (tylko wersja internetowa): ostatnio widziana strona, wyjazdy i miniatury.
const C = 'pamietnik-v2';
const STRONA = ['/', '/style.css', '/scal.js', '/app.js', '/ikona.svg', '/manifest.webmanifest', '/vendor/leaflet.css', '/vendor/leaflet.js', '/vendor/maplibre-gl.css', '/vendor/maplibre-gl.js', '/vendor/leaflet-maplibre-gl.js', '/vendor/markercluster.css', '/vendor/markercluster.js', '/vendor/qrcode.js', '/vendor/overpass-latin.woff2', '/vendor/overpass-latin-ext.woff2', '/vendor/images/layers.png', '/vendor/images/layers-2x.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => Promise.all(STRONA.map(u => fetch(u).then(r => r.ok && c.put(u, r)).catch(() => {})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
async function siecNajpierw(e, klucz) {
  const c = await caches.open(C);
  const siec = fetch(e.request).then(async r => { if (r.ok) await c.put(klucz, r.clone()); return r; });
  e.waitUntil(siec.catch(() => {}));
  const zapas = await c.match(klucz);
  if (!zapas) return siec;
  return Promise.race([siec.catch(() => zapas.clone()), new Promise(r => setTimeout(() => r(zapas), 5000))]); // słaby zasięg: nie każ czekać
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/^\/zdjecia\/.+-(mini|link)\.jpg$/.test(u.pathname)) {
    e.respondWith(caches.open(C).then(async c => await c.match(u.pathname) || fetch(e.request).then(r => { if (r.ok) e.waitUntil(c.put(u.pathname, r.clone())); return r; })));
  } else if (u.pathname === '/api/podroze' || STRONA.includes(u.pathname)) e.respondWith(siecNajpierw(e, u.pathname));
});
