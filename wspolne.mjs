// Wspólne dla wersji na komputerze (server.js) i w internecie (chmura/worker.js).
export const ID = /^[a-z0-9]{6,40}$/;
export const PLIK = /^[a-z0-9-]{1,60}\.(jpg|png|webp|gif|avif|mp4|mov|m4v|webm)$/;
export const TYPY_PLIKOW = {
  jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif',
  mp4: 'video/mp4', mov: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm',
};
export const CSP = "default-src 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org https://server.arcgisonline.com https://*.tile.opentopomap.org; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; frame-src https://www.youtube-nocookie.com; connect-src 'self' https://nominatim.openstreetmap.org https://overpass-api.de https://overpass.private.coffee https://api.nbp.pl https://tiles.openfreemap.org https://api.open-meteo.com https://archive-api.open-meteo.com; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
export const NAGLOWKI = { 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'strict-origin-when-cross-origin' };

// Sprawdza budowę wyjazdu przed zapisem. Zwraca opis błędu albo null.
const DATA = /^\d{4}-\d\d-\d\d$/, ELEMENT = /^[a-z0-9-]{1,60}$/;
const obiekt = x => !!x && typeof x === 'object' && !Array.isArray(x);
const brak = x => x === undefined || x === null;
const liczba = x => brak(x) || Number.isFinite(x);
const data = x => brak(x) || x === '' || (typeof x === 'string' && DATA.test(x));
const plik = x => brak(x) || (typeof x === 'string' && PLIK.test(x));
const TEKSTY = ['tytul', 'gdzie', 'kraj', 'opis', 'kolor', 'okladka', 'nazwa', 'notatka', 'adres', 'link', 'kategoria', 'waluta', 'podpis', 'tresc'];
const LICZBY = ['lat', 'lon', 'kwota', 'kurs', 'ocena', 'osoby', 'budzet'];
const pola = x => TEKSTY.every(k => brak(x[k]) || typeof x[k] === 'string') && LICZBY.every(k => liczba(x[k])) && (brak(x.ocena) || (x.ocena >= 0 && x.ocena <= 5));
export function bladWyjazdu(p) {
  if (!obiekt(p) || !pola(p)) return 'Niepoprawne dane wyjazdu';
  if (!DATA.test(p.od) || !DATA.test(p.do)) return 'Niepoprawna data wyjazdu';
  if (!brak(p.dni) && !(obiekt(p.dni) && Object.entries(p.dni).every(([d, t]) => DATA.test(d) && typeof t === 'string'))) return 'Niepoprawne zapiski';
  for (const k of ['miejsca', 'noclegi', 'koszty', 'zdjecia', 'pomysly', 'notatki']) {
    if (brak(p[k])) continue;
    if (!Array.isArray(p[k]) || !p[k].every(x => obiekt(x) && ELEMENT.test(x.id) && pola(x) && data(x.data) && data(x.od) && data(x.do) && plik(x.plik) && plik(x.mini))) return `Niepoprawne dane: ${k}`;
  }
  return null;
}

// Tytuł i miniatura filmiku z linku. Pytamy tylko YouTube i TikToka, nigdy dowolnego adresu.
export async function opisLinku(adres) {
  let u;
  try { u = new URL(adres); } catch { return {}; }
  const h = u.hostname.replace(/^(www|m)\./, ''), w = {};
  const zrodlo = ['youtube.com', 'youtu.be'].includes(h) ? 'https://www.youtube.com/oembed?format=json&url=' : h === 'tiktok.com' || h.endsWith('.tiktok.com') ? 'https://www.tiktok.com/oembed?url=' : null;
  if (!zrodlo) return w;
  const yt = h.startsWith('youtu') && (h === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1]);
  if (yt && /^[\w-]{6,20}$/.test(yt)) w.film = { typ: 'youtube', id: yt };
  try {
    const r = await fetch(zrodlo + encodeURIComponent(adres), { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return w;
    const d = await r.json();
    if (typeof d.title === 'string') w.nazwa = d.title.slice(0, 200);
    const m = new URL(d.thumbnail_url);
    if (m.protocol === 'https:' && /(^|\.)(ytimg\.com|tiktokcdn(-\w+)?\.com)$/.test(m.hostname)) {
      const o = await fetch(m.href, { signal: AbortSignal.timeout(6000), redirect: 'manual' });
      if (o.ok && /^image\/(jpeg|webp|png)/.test(o.headers.get('content-type'))) {
        const b = new Uint8Array(await o.arrayBuffer());
        if (b.length < 3e6) w.obraz = b;
      }
    }
  } catch { /* bez podglądu też jest dobrze */ }
  return w;
}
