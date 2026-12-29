// Pamiętnik podróży w internecie: Cloudflare Workers. Wyjazdy w bazie D1, zdjęcia i filmy w R2.
import { ID, PLIK, TYPY_PLIKOW, CSP, NAGLOWKI, bladWyjazdu, opisLinku } from '../wspolne.mjs';

const ROK = 31536000;
const MAX_JSON = 1.9e6;           // wiersz w D1 mieści 2 MB
const MAX_NARAZ = 95 * 1024 ** 2; // większe pliki idą w częściach
const GB = 1e9;

class Blad extends Error { constructor(kod, tekst) { super(tekst); this.kod = kod; } }
const json = (dane, kod = 200) => new Response(typeof dane === 'string' ? dane : JSON.stringify(dane), { status: kod, headers: { ...NAGLOWKI, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

let schemat;
const przygotuj = env => schemat ||= env.BAZA.batch([
  'CREATE TABLE IF NOT EXISTS podroze (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, json TEXT NOT NULL, usuniety TEXT)',
  'CREATE TABLE IF NOT EXISTS kopie (id TEXT, dzien TEXT, json TEXT NOT NULL, PRIMARY KEY (id, dzien))',
  'CREATE TABLE IF NOT EXISTS pliki (klucz TEXT PRIMARY KEY, bajty INTEGER NOT NULL, kosz TEXT)',
].map(q => env.BAZA.prepare(q))).catch(e => { schemat = null; throw e; });

/* ---------- logowanie ---------- */
const enc = new TextEncoder();
async function podpis(env, tekst) {
  const k = await crypto.subtle.importKey('raw', enc.encode(env.HASLO), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(tekst)));
}
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const rowne = (a, b) => { let r = a.length ^ b.length; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0); return r === 0; };
async function zalogowany(req, env) {
  const m = /(?:^|;\s*)sesja=(\d+)\.([a-f0-9]{64})/.exec(req.headers.get('Cookie') || '');
  return !!m && +m[1] > Date.now() / 1000 && rowne(m[2], hex(await podpis(env, 'sesja|' + m[1])));
}
async function login(req, env, bezpieczne) {
  if (+req.headers.get('Content-Length') > 2000) throw new Blad(413, 'Za dużo danych');
  const h = String((await req.formData()).get('haslo') || '').trim();
  // Porównujemy podpisy, nie same hasła, więc czas odpowiedzi nic nie zdradza.
  if (!rowne(hex(await podpis(env, 'haslo|' + h)), hex(await podpis(env, 'haslo|' + env.HASLO)))) return stronaLogowania('To nie jest właściwe hasło.');
  const exp = Math.floor(Date.now() / 1000) + ROK, s = bezpieczne ? '; Secure' : '';
  const o = new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store' } });
  o.headers.append('Set-Cookie', `sesja=${exp}.${hex(await podpis(env, 'sesja|' + exp))}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ROK}${s}`);
  o.headers.append('Set-Cookie', `tryb=chmura; SameSite=Lax; Path=/; Max-Age=${ROK}${s}`);
  return o;
}
const stronaLogowania = (blad = '') => new Response(`<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Pamiętnik podróży</title><link rel="icon" href="/ikona.svg"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/ikona-180.png"><link rel="stylesheet" href="/style.css"></head><body><form class="logowanie" method="post" action="/login"><img src="/ikona.svg" width="64" height="64" alt=""><h1>Pamiętnik podróży</h1><label for="h">Hasło</label><input id="h" name="haslo" type="password" autocomplete="current-password" autocapitalize="none" required autofocus>${blad ? `<p class="blad" role="alert">${blad}</p>` : ''}<button class="glowny">Wejdź</button></form></body></html>`,
  { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': CSP, ...NAGLOWKI } });

/* ---------- wyjazdy ---------- */
async function lista(env) {
  const { results } = await env.BAZA.prepare('SELECT rev, json FROM podroze WHERE usuniety IS NULL').all();
  // Sklejamy tekst bez parsowania: darmowy plan daje mało czasu procesora. Ostatnie "rev" wygrywa.
  return json(`{"bledy":[],"podroze":[${results.map(r => r.json.slice(0, -1) + `,"rev":${r.rev}}`).join(',')}]}`);
}
async function cialo(req) {
  if (+req.headers.get('Content-Length') > MAX_JSON) throw new Blad(413, 'Ten wyjazd ma już za dużo tekstu');
  const t = await req.text();
  if (enc.encode(t).length > MAX_JSON) throw new Blad(413, 'Ten wyjazd ma już za dużo tekstu');
  let d; try { d = JSON.parse(t); } catch { /* niżej */ }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Blad(400, 'Niepoprawne dane');
  return d;
}
async function zapisz(env, id, d) {
  const blad = bladWyjazdu(d);
  if (blad) throw new Blad(400, blad);
  const rev = Number.isInteger(d.rev) ? d.rev : 0, tresc = JSON.stringify({ ...d, id });
  const r = rev === 0
    ? [await env.BAZA.prepare('INSERT OR IGNORE INTO podroze (id, rev, json) VALUES (?, 1, ?)').bind(id, tresc).run()]
    : await env.BAZA.batch([
      env.BAZA.prepare("INSERT OR IGNORE INTO kopie SELECT id, date('now'), json FROM podroze WHERE id = ? AND rev = ?").bind(id, rev),
      env.BAZA.prepare('UPDATE podroze SET json = ?, rev = rev + 1 WHERE id = ? AND rev = ? AND usuniety IS NULL').bind(tresc, id, rev),
    ]);
  if (!r.at(-1).meta.changes) throw new Blad(409, 'Wyjazd zmieniono na innym urządzeniu');
  return json({ rev: rev + 1 });
}
const istnieje = async (env, id) => { if (!await env.BAZA.prepare('SELECT 1 FROM podroze WHERE id = ? AND usuniety IS NULL').bind(id).first()) throw new Blad(404, 'Nie ma takiego wyjazdu'); };

/* ---------- zdjęcia i filmy ---------- */
const zajete = async env => (await env.BAZA.prepare('SELECT COALESCE(SUM(bajty), 0) AS b FROM pliki').first()).b;
const limit = env => Number(env.LIMIT_GB || 9.5) * GB;
async function sprawdzMiejsce(env, bajty) {
  if (await zajete(env) + bajty > limit(env)) throw new Blad(507, 'Brak miejsca. Darmowy limit jest prawie pełny, usuń coś albo zwiększ limit');
}
const zapamietaj = (env, klucz, bajty) => env.BAZA.prepare('INSERT INTO pliki (klucz, bajty) VALUES (?, ?) ON CONFLICT (klucz) DO UPDATE SET bajty = excluded.bajty, kosz = NULL').bind(klucz, bajty).run();
const meta = plik => ({ httpMetadata: { contentType: TYPY_PLIKOW[plik.split('.').pop()] } });

async function plikApi(req, env, id, plik, q) {
  const klucz = `${id}/${plik}`, upload = q.get('upload');
  if (req.method === 'DELETE') { await env.BAZA.prepare("UPDATE pliki SET kosz = datetime('now') WHERE klucz = ?").bind(klucz).run(); return json({}); }
  if (req.method === 'POST' && q.has('start')) {
    await istnieje(env, id); await sprawdzMiejsce(env, Number(q.get('start')) || 0);
    return json({ upload: (await env.PLIKI.createMultipartUpload(klucz, meta(plik))).uploadId });
  }
  if (req.method === 'POST' && upload) {
    const { czesci } = await cialo(req);
    const o = await env.PLIKI.resumeMultipartUpload(klucz, upload).complete(czesci);
    await zapamietaj(env, klucz, o.size);
    return json({});
  }
  if (req.method === 'PUT') {
    const dl = Number(req.headers.get('Content-Length'));
    if (!dl || !req.body) throw new Blad(400, 'Pusty plik');
    if (dl > MAX_NARAZ) throw new Blad(413, 'Plik jest za duży');
    if (upload) {
      const nr = Number(q.get('nr'));
      if (!Number.isInteger(nr) || nr < 1 || nr > 10000) throw new Blad(400, 'Zły numer części');
      await sprawdzMiejsce(env, dl);
      const { partNumber, etag } = await env.PLIKI.resumeMultipartUpload(klucz, upload).uploadPart(nr, req.body);
      return json({ partNumber, etag });
    }
    await istnieje(env, id); await sprawdzMiejsce(env, dl);
    await zapamietaj(env, klucz, (await env.PLIKI.put(klucz, req.body, meta(plik))).size);
    return json({});
  }
  throw new Blad(405, 'Niedozwolona metoda');
}
async function pokazPlik(req, env, klucz) {
  const z = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') || ''), jest = z && (z[1] || z[2]);
  const range = jest && (z[1] ? { offset: +z[1], ...(z[2] && { length: Math.max(1, +z[2] - +z[1] + 1) }) } : { suffix: +z[2] });
  let o;
  try { o = await env.PLIKI.get(klucz, jest ? { range } : {}); }
  catch (e) { if (jest) return new Response(null, { status: 416 }); throw e; }
  if (!o) return json({ blad: 'Nie ma takiego pliku' }, 404);
  const h = new Headers({ 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=31536000, immutable', ...NAGLOWKI, 'Content-Security-Policy': CSP });
  h.set('Content-Type', o.httpMetadata?.contentType || 'application/octet-stream');
  if (!jest) { h.set('Content-Length', o.size); return new Response(o.body, { headers: h }); }
  const od = z[1] ? +z[1] : Math.max(0, o.size - +z[2]), dk = z[1] && z[2] ? Math.min(+z[2], o.size - 1) : o.size - 1;
  if (od > dk) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${o.size}` } });
  h.set('Content-Range', `bytes ${od}-${dk}/${o.size}`); h.set('Content-Length', dk - od + 1);
  return new Response(o.body, { status: 206, headers: h });
}

async function obsluz(req, env) {
  const u = new URL(req.url), cz = u.pathname.split('/').filter(Boolean), odczyt = req.method === 'GET' || req.method === 'HEAD';
  if (!env.HASLO || env.HASLO.length < 12) throw new Blad(500, 'Brakuje hasła (sekret HASLO, co najmniej 12 znaków)');
  const o = req.headers.get('Origin');
  if (!odczyt && o && o !== u.origin) throw new Blad(403, 'Niedozwolone źródło');
  if (u.pathname === '/login' && req.method === 'POST') return login(req, env, u.protocol === 'https:');
  if (u.pathname === '/wyloguj' && req.method === 'POST') {
    const w = new Response(null, { status: 204 });
    for (const c of ['sesja', 'tryb']) w.headers.append('Set-Cookie', `${c}=; Path=/; Max-Age=0`);
    return w;
  }
  const publiczne = /^\/(style\.css|ikona[\w-]*\.(svg|png)|manifest\.webmanifest|sw\.js|vendor\/overpass-[\w-]+\.woff2)$/.test(u.pathname);
  if (!publiczne && !await zalogowany(req, env)) return cz[0] === 'api' || cz[0] === 'zdjecia' ? json({ blad: 'Zaloguj się ponownie' }, 401) : stronaLogowania();

  if (cz[0] === 'api') {
    await przygotuj(env);
    if (cz[1] === 'miejsce' && odczyt) return json({ zajete: await zajete(env), limit: limit(env) });
    if (cz[1] === 'podroze') {
      const [, , id, zd, plik] = cz;
      if (!id && odczyt) return lista(env);
      if (!ID.test(id || '')) throw new Blad(400, 'Zły identyfikator');
      if (!zd && req.method === 'PUT') return zapisz(env, id, await cialo(req));
      if (!zd && req.method === 'DELETE') {
        await env.BAZA.batch([env.BAZA.prepare("UPDATE podroze SET usuniety = datetime('now') WHERE id = ?").bind(id), env.BAZA.prepare("UPDATE pliki SET kosz = datetime('now') WHERE klucz >= ? AND klucz < ?").bind(id + '/', id + '0')]);
        return json({});
      }
      if (zd === 'link' && req.method === 'POST') {
        await istnieje(env, id);
        const { obraz, ...w } = await opisLinku((await cialo(req)).link);
        if (obraz) {
          await sprawdzMiejsce(env, obraz.length);
          w.mini = crypto.randomUUID().slice(0, 18) + '-link.jpg';
          await env.PLIKI.put(`${id}/${w.mini}`, obraz, meta(w.mini)); await zapamietaj(env, `${id}/${w.mini}`, obraz.length);
        }
        return json(w);
      }
      if (zd === 'zdjecia' && PLIK.test(plik || '')) return plikApi(req, env, id, plik, u.searchParams);
    }
    throw new Blad(404, 'Nie ma takiej operacji');
  }
  if (!odczyt) throw new Blad(405, 'Niedozwolona metoda');
  if (cz[0] === 'zdjecia' && ID.test(cz[1] || '') && PLIK.test(cz[2] || '')) return pokazPlik(req, env, `${cz[1]}/${cz[2]}`);
  const a = await env.STRONA.fetch(req), w = new Response(a.body, a);
  for (const [k, v] of Object.entries({ ...NAGLOWKI, 'Content-Security-Policy': CSP })) w.headers.set(k, v);
  w.headers.set('X-Robots-Tag', 'noindex');
  return w;
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url), https = u.protocol === 'https:';
    // Hasło i ciasteczko nigdy nie idą otwartym tekstem (localhost służy tylko do testów).
    if (!https && !['localhost', '127.0.0.1'].includes(u.hostname)) { u.protocol = 'https:'; return Response.redirect(u.href, 301); }
    try {
      const o = await obsluz(req, env);
      if (https) o.headers.set('Strict-Transport-Security', 'max-age=31536000');
      return o;
    }
    catch (e) {
      if (!(e instanceof Blad)) console.error(e);
      return json({ blad: e instanceof Blad ? e.message : 'Błąd serwera, spróbuj ponownie' }, e instanceof Blad ? e.kod : 500);
    }
  },
  // Raz dziennie: usunięte rzeczy starsze niż 30 dni znikają na dobre i zwalniają miejsce.
  async scheduled(_, env) {
    await przygotuj(env);
    const { results } = await env.BAZA.prepare("SELECT klucz FROM pliki WHERE kosz < datetime('now', '-30 days') LIMIT 90").all();
    if (results.length) {
      const k = results.map(r => r.klucz);
      await env.PLIKI.delete(k);
      await env.BAZA.prepare(`DELETE FROM pliki WHERE klucz IN (${k.map(() => '?').join(',')})`).bind(...k).run();
    }
    await env.BAZA.batch(["DELETE FROM podroze WHERE usuniety < datetime('now', '-30 days')", "DELETE FROM kopie WHERE dzien < date('now', '-60 days')"].map(q => env.BAZA.prepare(q)));
  },
};
