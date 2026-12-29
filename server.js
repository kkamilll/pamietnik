// Pamiętnik podróży: mały lokalny serwer, bez zewnętrznych bibliotek.
// Każdy wyjazd to folder: dane/<id>/podroz.json + dane/<id>/zdjecia/
const http = require('node:http');
const os = require('node:os');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { Transform } = require('node:stream');
const { exec } = require('node:child_process');
const { ID, PLIK, CSP, NAGLOWKI, bladWyjazdu, opisLinku } = require('./wspolne.mjs');

const PORT = Number(process.env.PORT) || 4870;
const PUBLIC = path.join(__dirname, 'public');
const DANE = process.env.DANE ? path.resolve(process.env.DANE) : path.join(__dirname, 'dane');
const KOSZ = path.join(DANE, '_kosz');
const MAX_JSON = 10 * 1024 * 1024;
const MAX_FOTO = 80 * 1024 * 1024;
const MAX_FILM = 4 * 1024 * 1024 * 1024;
const FILM = /\.(mp4|mov|m4v|webm)$/;
const TYPY = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
  '.mp4': 'video/mp4', '.mov': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm',
};

class Blad extends Error { constructor(kod, tekst) { super(tekst); this.kod = kod; } }

fs.mkdirSync(DANE, { recursive: true });

/* Dostęp z telefonu: ta sama sieć Wi-Fi + tajny klucz z kodu QR. Nowy klucz odłącza wszystkie telefony. */
const PLIK_KLUCZA = path.join(DANE, '_telefon.json');
function nowyKlucz() {
  const klucz = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(PLIK_KLUCZA, JSON.stringify({ klucz }));
  return klucz;
}
let KLUCZ = (() => {
  try { const k = JSON.parse(fs.readFileSync(PLIK_KLUCZA, 'utf8')).klucz; if (/^[a-f0-9]{32}$/.test(k)) return k; } catch { /* tworzymy nowy */ }
  return nowyKlucz();
})();
const dobryKlucz = k => typeof k === 'string' && k.length === KLUCZ.length && Buffer.byteLength(k) === KLUCZ.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(KLUCZ));
const WIRTUALNE = /vethernet|virtualbox|vmware|wsl|docker|bluetooth|tailscale|loopback/i;
const adresy = () => Object.entries(os.networkInterfaces())
  .flatMap(([n, l]) => l.filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map(a => ({ n, ip: a.address })))
  .filter(a => !WIRTUALNE.test(a.n)).sort((a, b) => b.ip.startsWith('192.168.') - a.ip.startsWith('192.168.')).map(a => a.ip);

const json = (res, kod, dane) => {
  res.writeHead(kod, { ...NAGLOWKI, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(dane));
};
const plikPodrozy = id => path.join(DANE, id, 'podroz.json');
const wczytaj = id => JSON.parse(fs.readFileSync(plikPodrozy(id), 'utf8'));

function wszystkie() {
  const podroze = [], bledy = [];
  for (const d of fs.readdirSync(DANE, { withFileTypes: true })) {
    if (!d.isDirectory() || !ID.test(d.name) || !fs.existsSync(plikPodrozy(d.name))) continue;
    try { podroze.push(wczytaj(d.name)); } catch (e) { console.error(d.name, e.message); bledy.push(d.name); }
  }
  return { podroze, bledy };
}

async function cialoJson(req) {
  const czesci = []; let ile = 0;
  for await (const c of req) {
    ile += c.length;
    if (ile > MAX_JSON) throw new Blad(413, 'Za dużo danych');
    czesci.push(c);
  }
  try { return JSON.parse(Buffer.concat(czesci).toString('utf8')); } catch { throw new Blad(400, 'Niepoprawne dane'); }
}

function zapisz(id, nowa) {
  const blad = bladWyjazdu(nowa);
  if (blad) throw new Blad(400, blad);
  const plik = plikPodrozy(id);
  const istnieje = fs.existsSync(plik);
  const rev = istnieje ? wczytaj(id).rev : 0;
  if ((nowa.rev || 0) !== rev) throw new Blad(409, 'Wyjazd zmieniono w innej karcie');
  fs.mkdirSync(path.join(DANE, id, 'zdjecia'), { recursive: true });
  if (istnieje) { // kopia stanu sprzed pierwszej zmiany danego dnia
    const kopie = path.join(DANE, id, 'kopie');
    const kopia = path.join(kopie, `podroz-${new Date().toLocaleDateString('sv')}.json`);
    fs.mkdirSync(kopie, { recursive: true });
    if (!fs.existsSync(kopia)) fs.copyFileSync(plik, kopia);
  }
  const wynik = { ...nowa, id, rev: rev + 1 };
  fs.writeFileSync(plik + '.tmp', JSON.stringify(wynik, null, 2));
  fs.renameSync(plik + '.tmp', plik);
  return wynik.rev;
}

function doKosza(sciezka, nazwa) {
  if (!fs.existsSync(sciezka)) return;
  fs.mkdirSync(KOSZ, { recursive: true });
  fs.renameSync(sciezka, path.join(KOSZ, `${Date.now()}-${nazwa}`));
}

function wyslijPlik(req, res, plik, cache) {
  fs.stat(plik, (err, st) => {
    if (err || !st.isFile()) return json(res, 404, { blad: 'Nie ma takiego pliku' });
    // Fragmenty pliku: bez tego iPhone nie odtworzy filmu i nie da się przewijać.
    const z = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let od = 0, dk = st.size - 1, czesc = false;
    if (z && (z[1] || z[2])) {
      czesc = true;
      if (z[1]) { od = +z[1]; if (z[2]) dk = Math.min(+z[2], dk); } else od = Math.max(0, st.size - +z[2]);
      if (od > dk) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    }
    res.writeHead(czesc ? 206 : 200, {
      ...(czesc && { 'Content-Range': `bytes ${od}-${dk}/${st.size}` }), 'Accept-Ranges': 'bytes',
      'Content-Type': TYPY[path.extname(plik)] || 'application/octet-stream',
      'Content-Length': st.size ? dk - od + 1 : 0, 'Cache-Control': cache,
      ...NAGLOWKI, 'Content-Security-Policy': CSP,
    });
    if (!st.size) return res.end();
    const s = fs.createReadStream(plik, { start: od, end: dk });
    s.on('error', () => res.destroy()).pipe(res);
    res.on('close', () => s.destroy());
  });
}

async function obsluz(req, res) {
  // Ten komputer wchodzi bez pytania, telefon musi mieć klucz z kodu QR. Obce witryny nie dostaną się do danych.
  const host = req.headers.host;
  const lokalnie = (host === `localhost:${PORT}` || host === `127.0.0.1:${PORT}`) && /^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress);
  if (!lokalnie) {
    if (!adresy().some(ip => host === `${ip}:${PORT}`)) throw new Blad(403, 'Niedozwolony adres');
    const k = /[?&]k=([a-f0-9]{32})(?:&|$)/.exec(req.url)?.[1];
    if (req.method === 'GET' && dobryKlucz(k)) {
      res.writeHead(302, { Location: '/', 'Set-Cookie': `klucz=${KLUCZ}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000`, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (!dobryKlucz(/(?:^|;\s*)klucz=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1])) {
      res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
      return res.end('<!DOCTYPE html><html lang="pl"><meta name="viewport" content="width=device-width"><title>Pamiętnik podróży</title><body style="font:19px/1.5 sans-serif;margin:15vh auto;max-width:22em;padding:0 20px"><h1>Połącz telefon</h1><p>Otwórz pamiętnik na komputerze, kliknij „Telefon” i zeskanuj kod QR.</p>');
    }
  }
  if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== `http://${host}`) throw new Blad(403, 'Niedozwolone źródło');

  let sciezka;
  try { sciezka = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { throw new Blad(400, 'Niepoprawny adres'); }
  if (sciezka.includes('\0')) throw new Blad(400, 'Niepoprawny adres');
  const cz = sciezka.split('/').filter(Boolean);

  if (cz[0] === 'api' && cz[1] === 'telefon' && ['GET', 'POST'].includes(req.method)) {
    if (!lokalnie) throw new Blad(403, 'Kod QR pokazuje tylko komputer');
    if (req.method === 'POST') KLUCZ = nowyKlucz();
    return json(res, 200, { adresy: adresy().map(ip => `http://${ip}:${PORT}/?k=${KLUCZ}`) });
  }
  if (cz[0] === 'api' && cz[1] === 'podroze') {
    const [, , id, zd, plik] = cz;
    if (!id && req.method === 'GET') return json(res, 200, wszystkie());
    if (!ID.test(id || '')) throw new Blad(400, 'Zły identyfikator');
    if (!zd) {
      if (req.method === 'PUT') return json(res, 200, { rev: zapisz(id, await cialoJson(req)) });
      if (req.method === 'DELETE') { doKosza(path.join(DANE, id), id); return json(res, 200, {}); }
    }
    if (zd === 'link' && req.method === 'POST') {
      if (!fs.existsSync(plikPodrozy(id))) throw new Blad(404, 'Nie ma takiego wyjazdu');
      const { obraz, ...w } = await opisLinku((await cialoJson(req))?.link);
      if (obraz) {
        w.mini = crypto.randomBytes(8).toString('hex') + '-link.jpg';
        fs.writeFileSync(path.join(DANE, id, 'zdjecia', w.mini), obraz);
      }
      return json(res, 200, w);
    }
    if (zd === 'zdjecia' && PLIK.test(plik || '')) {
      const cel = path.join(DANE, id, 'zdjecia', plik);
      if (req.method === 'DELETE') { doKosza(cel, plik); return json(res, 200, {}); }
      if (req.method === 'PUT') {
        if (!fs.existsSync(plikPodrozy(id))) throw new Blad(404, 'Nie ma takiego wyjazdu');
        const tmp = `${cel}.${crypto.randomBytes(4).toString('hex')}.tmp`;
        let ile = 0;
        const limit = new Transform({ transform(c, _, cb) { ile += c.length; cb(ile > (FILM.test(plik) ? MAX_FILM : MAX_FOTO) ? new Blad(413, 'Plik jest za duży (zdjęcia do 80 MB, filmy do 4 GB)') : null, c); } });
        try { await pipeline(req, limit, fs.createWriteStream(tmp)); }
        catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
        fs.renameSync(tmp, cel);
        return json(res, 200, {});
      }
    }
    throw new Blad(404, 'Nie ma takiej operacji');
  }
  if (req.method !== 'GET') throw new Blad(405, 'Niedozwolona metoda');
  if (cz[0] === 'zdjecia' && ID.test(cz[1] || '') && PLIK.test(cz[2] || ''))
    return wyslijPlik(req, res, path.join(DANE, cz[1], 'zdjecia', cz[2]), 'private, max-age=31536000, immutable');

  const plik = path.join(PUBLIC, sciezka === '/' ? 'index.html' : sciezka);
  if (!plik.startsWith(PUBLIC + path.sep)) throw new Blad(403, 'Niedozwolona ścieżka');
  wyslijPlik(req, res, plik, 'no-cache');
}

const otworz = () => { if (!process.env.BEZ_PRZEGLADARKI) exec(process.platform === 'win32' ? `start "" http://localhost:${PORT}` : `open http://localhost:${PORT} || xdg-open http://localhost:${PORT}`); };

const serwer = http.createServer((req, res) => obsluz(req, res).catch(e => {
  // Szczegóły (np. ścieżki na dysku) zostają w oknie serwera, przeglądarka dostaje ogólny opis.
  if (!(e instanceof Blad)) console.error(e);
  if (res.headersSent) return res.destroy();
  if (e instanceof Blad) return json(res, e.kod, { blad: e.message });
  json(res, 500, { blad: e.code === 'ENOSPC' ? 'Brak miejsca na dysku' : ['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? 'Plik jest zajęty przez inny program. Spróbuj za chwilę' : 'Błąd serwera. Szczegóły są w czarnym oknie' });
}));
serwer.on('error', e => {
  if (e.code === 'EADDRINUSE') { console.log('Pamiętnik już działa, otwieram przeglądarkę.'); otworz(); setTimeout(() => process.exit(0), 1000); }
  else throw e;
});
serwer.requestTimeout = 2 * 60 * 60 * 1000; // duże filmy z telefonu mogą iść długo
serwer.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  Pamiętnik podróży działa: http://localhost:${PORT}\n  Dane: ${DANE}\n\n  Zamknij to okno, żeby wyłączyć aplikację.\n`);
  otworz();
});
