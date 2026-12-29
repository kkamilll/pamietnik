'use strict';
/* ---------- narzędzia ---------- */
const $ = (s, o = document) => o.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nowyId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
const odmiana = (n, a, b, c) => n === 1 ? a : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? b : c;
const ile = (n, a, b, c) => `${n.toLocaleString('pl-PL')} ${odmiana(n, a, b, c)}`;
const zl = n => `${Math.round(n).toLocaleString('pl-PL')}\u00a0zł`;
const kwotaTxt = (n, w) => w === 'PLN' ? n.toLocaleString('pl-PL', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + '\u00a0zł'
  : n.toLocaleString('pl-PL', { maximumFractionDigits: 2 }) + '\u00a0' + w;

const DZIEN = 864e5;
const naMs = d => Date.parse(d + 'T00:00:00Z');
const naDate = ms => new Date(ms).toISOString().slice(0, 10);
const dodajDni = (d, n) => naDate(naMs(d) + n * DZIEN);
const roznica = (a, b) => Math.round((naMs(b) - naMs(a)) / DZIEN);
const dzis = () => new Date().toLocaleDateString('sv');
const dataTxt = (d, o) => new Date(naMs(d)).toLocaleDateString('pl-PL', { timeZone: 'UTC', ...o });
const DM = { day: 'numeric', month: 'long' }, DMR = { ...DM, year: 'numeric' };
function zakres(a, b) {
  if (a === b) return dataTxt(a, DMR);
  if (a.slice(0, 7) === b.slice(0, 7)) return `${+a.slice(8)}–${dataTxt(b, DMR)}`;
  return `${dataTxt(a, a.slice(0, 4) === b.slice(0, 4) ? DM : DMR)} – ${dataTxt(b, DMR)}`;
}
const linkOk = u => /^https?:\/\//i.test(u || '') ? u : '';

const KOLORY = { czerwony: '#d0342c', niebieski: '#1f62b5', zielony: '#2b8a4b', zolty: '#e8b400', czarny: '#26302b' };
const KATEGORIE = ['Transport', 'Jedzenie', 'Atrakcje', 'Zakupy', 'Paliwo i parkingi', 'Ubezpieczenie', 'Inne'];
const WALUTY = ['PLN', 'EUR', 'USD', 'GBP', 'CZK', 'CHF', 'HUF', 'NOK', 'SEK', 'DKK', 'ISK', 'RON', 'BGN', 'HRK', 'TRY', 'UAH', 'ALL', 'BAM', 'MKD', 'RSD', 'GEL', 'EGP', 'MAD', 'TND', 'AED', 'ILS', 'THB', 'VND', 'IDR', 'JPY', 'KRW', 'CNY', 'INR', 'CAD', 'AUD', 'NZD', 'MXN', 'BRL'];

/* ---------- dane i zapis ---------- */
let podroze = [], brudne = new Set(), zapisTrwa = null, zegar;

async function api(url, opcje) {
  let r;
  try { r = await fetch(url, opcje); } catch { throw new Error(CHMURA ? 'Brak internetu.' : 'Brak połączenia. Na komputerze musi być otwarte okno start.bat, a telefon musi być w tym samym Wi-Fi.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.blad || 'Coś poszło nie tak'), { kod: r.status });
  return d;
}
const CHMURA = /(?:^|;\s*)tryb=chmura/.test(document.cookie); // wersja internetowa (chmura/worker.js)
const LISTY = ['miejsca', 'noclegi', 'koszty', 'zdjecia', 'pomysly', 'notatki'];
const bazy = new Map(); // ostatni stan znany serwerowi, potrzebny do łączenia zmian
const norm = p => ({ pomysly: [], notatki: [], ...p }); // starsze wyjazdy nie mają tych list
const takie = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Niewysłane zmiany leżą w pamięci przeglądarki, więc przetrwają brak zasięgu i zamknięcie strony.
const zalegle = { czytaj() { try { return JSON.parse(localStorage.zalegle || '{}'); } catch { return {}; } }, pisz(z) { try { if (Object.keys(z).length) localStorage.zalegle = JSON.stringify(z); else localStorage.removeItem('zalegle'); return true; } catch { return false; } } };
let odlozone = true;
function odloz(p) { const z = zalegle.czytaj(); z[p.id] = { p, baza: bazy.get(p.id) }; odlozone = zalegle.pisz(z); }
function wyslane(id) { const z = zalegle.czytaj(); if (z[id]) { delete z[id]; zalegle.pisz(z); } }

// Łączy zmiany z dwóch urządzeń: b = wspólny punkt wyjścia, l = tutaj, s = serwer. Zmienia l w miejscu.
function scal(b, l, s) {
  b = b || {};
  for (const k of new Set([...Object.keys(s), ...Object.keys(l)])) if (k !== 'dni' && !LISTY.includes(k) && takie(l[k], b[k])) l[k] = s[k];
  const dni = {}, bd = b.dni || {};
  for (const d of new Set([...Object.keys(s.dni || {}), ...Object.keys(l.dni)])) {
    const L = l.dni[d] || '', B = bd[d] || '', S = s.dni?.[d] || '';
    dni[d] = L === B || L === S ? S : S === B ? L : L && S.includes(L) ? S : S && L.includes(S) ? L : `${S}\n${B && L.startsWith(B) ? L.slice(B.length).trim() : L}`;
  }
  l.dni = dni;
  for (const k of LISTY) {
    const wB = new Map((b[k] || []).map(x => [x.id, x])), wL = new Map(l[k].map(x => [x.id, x])), wS = new Set((s[k] || []).map(x => x.id));
    const wynik = [];
    for (const x of s[k] || []) {
      const t = wL.get(x.id);
      if (!t) { if (!wB.has(x.id)) wynik.push(x); } // nie ma tutaj, a było: usunięte tutaj
      else wynik.push(takie(t, wB.get(x.id)) ? Object.assign(t, x) : t);
    }
    const nowe = l[k].filter(x => !wS.has(x.id) && !(wB.has(x.id) && takie(x, wB.get(x.id))));
    l[k] = k === 'pomysly' ? [...nowe, ...wynik] : [...wynik, ...nowe];
  }
  l.rev = s.rev;
  return l;
}
function przyjmij(d) {
  const z = zalegle.czytaj();
  podroze = d.podroze.map(norm);
  for (const p of podroze) bazy.set(p.id, JSON.parse(JSON.stringify(p)));
  for (const [id, { p, baza }] of Object.entries(z)) {
    const i = podroze.findIndex(x => x.id === id);
    if (i >= 0) podroze[i] = scal(baza, norm(p), podroze[i]);
    else if (!p.rev) podroze.push(norm(p));
    else { wyslane(id); continue; } // usunięty na innym urządzeniu
    brudne.add(id);
  }
}
async function wczytaj() {
  const d = await api('/api/podroze');
  przyjmij(d);
  if (d.bledy.length) powiedz(`Nie udało się odczytać: ${d.bledy.join(', ')}. Starsza wersja jest w folderze dane, w podfolderze „kopie”.`, true);
  if (brudne.size) oproznij();
}
function zapisz(p, opoznienie = 0) {
  brudne.add(p.id); odloz(p);
  clearTimeout(zegar);
  if (opoznienie) { zegar = setTimeout(oproznij, opoznienie); return Promise.resolve(); }
  return oproznij();
}
function oproznij() {
  if (zapisTrwa) return zapisTrwa;
  zapisTrwa = (async () => {
    let konflikty = 0;
    while (brudne.size) {
      const id = [...brudne][0];
      const p = podroze.find(x => x.id === id);
      brudne.delete(id);
      if (!p) continue;
      const migawka = JSON.stringify(p);
      try {
        p.rev = (await api('/api/podroze/' + id, { method: 'PUT', body: migawka })).rev;
        bazy.set(id, { ...JSON.parse(migawka), rev: p.rev });
        if (!brudne.has(id)) wyslane(id); else odloz(p);
        if ($('#komunikat').dataset.zapis) powiedz('');
        if (CHMURA) caches?.open('pamietnik-v1').then(c => c.put('/api/podroze', new Response(JSON.stringify({ podroze, bledy: [] })))).catch(() => {});
      } catch (e) {
        brudne.add(id);
        if (e.kod === 409 && konflikty++ < 4) {
          const s = await api('/api/podroze').then(d => d.podroze.find(x => x.id === id), () => null);
          if (s) {
            scal(bazy.get(id), p, norm(s)); bazy.set(id, norm(JSON.parse(JSON.stringify(s)))); odloz(p);
            if (!document.querySelector('dialog[open]')) rysuj();
            powiedz('Połączyłem zmiany z innego urządzenia.');
            continue;
          }
          if (s === undefined) {
            brudne.delete(id); wyslane(id); podroze = podroze.filter(x => x !== p); rysuj();
            powiedz('Ten wyjazd usunięto na innym urządzeniu.', true);
            continue;
          }
        }
        if (e.kod === 401) return location.replace('/');
        powiedz(CHMURA && !e.kod && odlozone ? 'Brak zasięgu. Zmiany są w tym urządzeniu, wyślę je, gdy wróci internet.' : 'Nie zapisano. ' + e.message, true, { t: 'Spróbuj ponownie', f: oproznij });
        $('#komunikat').dataset.zapis = '1';
        return;
      }
    }
  })().finally(() => { zapisTrwa = null; });
  return zapisTrwa;
}
addEventListener('online', oproznij);
setInterval(() => { if (brudne.size && !document.hidden) oproznij(); }, 30000);
// Komputer i telefon naraz: po powrocie do karty wczytaj to, co dodano na drugim urządzeniu.
let odswiezam = false;
async function odswiez() {
  const zajete = () => brudne.size || zapisTrwa || wysylanie || document.querySelector('dialog[open]') || document.activeElement?.matches('textarea, input');
  if (odswiezam || document.hidden || zajete()) return;
  odswiezam = true;
  try {
    const przed = JSON.stringify(podroze), d = await api('/api/podroze');
    if (!zajete() && JSON.stringify(d.podroze.map(norm)) !== przed) { przyjmij(d); rysuj(); }
  } catch { /* spróbujemy przy następnym powrocie */ } finally { odswiezam = false; }
}
document.addEventListener('visibilitychange', () => document.hidden ? oproznij() : odswiez());
addEventListener('focus', odswiez);
addEventListener('beforeunload', e => { if (!brudne.size && !zapisTrwa) return; oproznij(); if (!CHMURA || !odlozone) e.preventDefault(); });

let znikanie;
function powiedz(tekst, zostan, akcja) {
  const k = $('#komunikat');
  clearTimeout(znikanie);
  delete k.dataset.zapis;
  k.textContent = tekst;
  k.classList.toggle('widoczny', !!tekst);
  if (akcja) { const b = document.createElement('button'); b.textContent = akcja.t; b.onclick = akcja.f; k.append(b); }
  if (tekst && zostan && !akcja) { const b = document.createElement('button'); b.textContent = 'OK'; b.onclick = () => powiedz(''); k.append(b); }
  if (tekst && !zostan) znikanie = setTimeout(() => powiedz(''), 3500);
}

/* ---------- obliczenia ---------- */
const dniIle = p => roznica(p.od, p.do) + 1;
const wPln = x => (x.kwota || 0) * (x.kurs || 1);
const wszystkieKoszty = p => [
  ...p.noclegi.filter(n => n.kwota).map(n => ({ ...n, opis: n.nazwa, kategoria: 'Noclegi', data: n.od, nocleg: true })),
  ...p.koszty,
];
const suma = p => wszystkieKoszty(p).reduce((s, k) => s + wPln(k), 0);
const maPunkt = x => Number.isFinite(x.lat) && Number.isFinite(x.lon);
const punktPodrozy = p => maPunkt(p) ? p : [...p.miejsca, ...p.noclegi, ...p.zdjecia].find(maPunkt);
const poDacie = (a, b) => (a.data || '9999').localeCompare(b.data || '9999');
const miejscaPoKolei = p => [...p.miejsca].sort(poDacie);
const foto = (p, z, mini) => `/zdjecia/${p.id}/${esc(mini ? z.mini : z.plik)}`;
const okladka = p => p.zdjecia.find(z => z.id === p.okladka) || p.zdjecia[0];
const trasaPkt = p => miejscaPoKolei(p).filter(maPunkt);
const dlugosc = p => trasaPkt(p).reduce((s, m, i, l) => i ? s + L.latLng(l[i - 1].lat, l[i - 1].lon).distanceTo([m.lat, m.lon]) / 1000 : 0, 0);
const kraje = p => (p.kraj || '').split(',').map(s => s.trim()).filter(Boolean);
const styl = p => `--t:${KOLORY[p.kolor] || KOLORY.czerwony}`;

/* ---------- mapa ---------- */
const TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_O = { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' };
const ikona = (html, r) => L.divIcon({ html, className: 'zn', iconSize: r, iconAnchor: [r[0] / 2, r[1] / 2] });
const mapa = L.map('mapa', { zoomControl: false, maxZoom: 19 }).setView([50, 15], 4);
L.control.zoom({ position: 'topright', zoomInTitle: 'Przybliż', zoomOutTitle: 'Oddal' }).addTo(mapa);
const OSM = TILE_O.attribution, ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const PODKLADY = {
  Mapa: L.layerGroup(),
  Satelita: L.layerGroup([L.tileLayer(ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Zdjęcia © Esri, Maxar, Earthstar Geographics' }), L.tileLayer(ESRI + 'Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, pane: 'shadowPane' })]),
  Teren: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxNativeZoom: 17, maxZoom: 19, attribution: OSM + ', © <a href="https://opentopomap.org">OpenTopoMap</a>' }),
  Szczegóły: L.tileLayer(TILE, TILE_O),
};
// Mapa wektorowa OpenFreeMap z polskimi nazwami. Gdy nie da się jej włączyć, wchodzi zwykły OpenStreetMap.
fetch('https://tiles.openfreemap.org/styles/liberty').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(styl => {
  for (const w of styl.layers) if (JSON.stringify(w.layout?.['text-field'] ?? '').includes('name')) w.layout['text-field'] = ['coalesce', ['get', 'name:pl'], ['get', 'name:latin'], ['get', 'name']];
  PODKLADY.Mapa.addLayer(L.maplibreGL({ style: styl, attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © OpenMapTiles, ' + OSM }));
}).catch(() => { PODKLADY.Mapa.clearLayers(); PODKLADY.Mapa.addLayer(L.tileLayer(TILE, TILE_O)); });
let podklad; try { podklad = localStorage.podklad; } catch { /* pamięć wyłączona */ }
(PODKLADY[podklad] || PODKLADY.Mapa).addTo(mapa);
L.control.layers(PODKLADY, null, { position: 'bottomright' }).addTo(mapa);
mapa.on('baselayerchange', e => { try { localStorage.podklad = e.name; } catch { /* pamięć wyłączona */ } });
const grupa = klasa => L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48, iconCreateFunction: c => ikona(`<span class="grupa ${klasa}" style="--k:${c.getAllChildMarkers()[0].options.kolor || ''}">${c.getChildCount()}</span>`, [38, 38]) });
const fotki = grupa('fotki').addTo(mapa), znalezione = grupa('').addTo(mapa);
const warstwa = L.layerGroup().addTo(mapa);
let znaczniki = {}, widokMapy = '';
new ResizeObserver(() => mapa.invalidateSize()).observe($('#mapa'));

function dymek(m, tytul, reszta) {
  const d = document.createElement('div'), b = document.createElement('b');
  b.textContent = tytul; d.append(b);
  if (reszta) d.append(document.createElement('br'), reszta);
  return m.bindTooltip(d, { direction: 'top', offset: [0, -12] });
}
function rysujMape(p) {
  warstwa.clearLayers(); fotki.clearLayers(); znaczniki = {};
  if ((p?.id || '') !== poiDla) { poiDla = p?.id || ''; czyscPoi(); }
  $('#narzedzia').hidden = !p;
  if (przelotTrwa()) stopPrzelot();
  $('#przelot').hidden = !p || trasaPkt(p).length < 2;
  const pkt = [];
  const dodaj = (id, x, ik, tytul, reszta, klik, cel = warstwa) => {
    const m = dymek(L.marker([x.lat, x.lon], { icon: ik, alt: tytul }), tytul, reszta).addTo(cel);
    if (klik) m.on('click', klik);
    znaczniki[id] = m; pkt.push([x.lat, x.lon]);
  };
  if (!p) {
    for (const w of podroze) {
      const x = punktPodrozy(w);
      if (x) dodaj(w.id, x, ikona(`<span class="szlak" style="${styl(w)}"></span>`, [26, 26]), w.tytul, zakres(w.od, w.do), () => { location.hash = '#/w/' + w.id; });
    }
  } else {
    const trasa = miejscaPoKolei(p).filter(maPunkt);
    if (trasa.length > 1) {
      const l = trasa.map(m => [m.lat, m.lon]);
      L.polyline(l, { color: '#fff', weight: 9, opacity: .85, interactive: false }).addTo(warstwa);
      L.polyline(l, { color: KOLORY[p.kolor], weight: 4, dashArray: '1 9', lineCap: 'round', interactive: false }).addTo(warstwa);
    }
    p.zdjecia.filter(maPunkt).forEach(z => dodaj(z.id, z, ikona(`<img src="${foto(p, z, 1)}" alt="">`, [36, 36]), z.podpis || (z.film ? 'Film' : 'Zdjęcie'), z.data ? dataTxt(z.data, DM) : '', () => otworzZdjecie(p, z.id), fotki));
    p.noclegi.filter(maPunkt).forEach(n => dodaj(n.id, n, ikona('<span class="lozko"><svg viewBox="0 0 24 24"><path d="M3 6v13M3 15h18v4M21 15v-2a3 3 0 0 0-3-3h-7v5M7 12.2v-.4"/></svg></span>', [30, 30]), n.nazwa, zakres(n.od, n.do), () => formNocleg(p, n)));
    trasa.forEach((m, i) => dodaj(m.id, m, ikona(`<span class="numer" style="${styl(p)}">${i + 1}</span>`, [28, 28]), m.nazwa, m.data ? dataTxt(m.data, DM) : '', () => formMiejsce(p, m)));
    if (!pkt.length && maPunkt(p)) dodaj(p.id, p, ikona(`<span class="szlak" style="${styl(p)}"></span>`, [26, 26]), p.tytul);
  }
  const klucz = (p ? p.id : 'start') + JSON.stringify(pkt);
  if (klucz !== widokMapy && pkt.length) mapa.fitBounds(pkt, { padding: [60, 60], maxZoom: p ? 14 : 6 });
  widokMapy = klucz;
}
/* ---------- hotele i miejsca z OpenStreetMap ---------- */
const POI = {
  hotele: { t: 'Hotele', k: '#26302b', q: ['["tourism"~"^(hotel|hostel|guest_house|motel|apartment|chalet|camp_site|alpine_hut)$"]'] },
  jedzenie: { t: 'Jedzenie', k: '#b4481a', q: ['["amenity"~"^(restaurant|cafe|bar|pub|ice_cream|fast_food)$"]'] },
  atrakcje: { t: 'Atrakcje', k: '#7a3b9a', q: ['["tourism"~"^(attraction|museum|gallery|zoo|theme_park|aquarium)$"]', '["historic"~"^(castle|monument|ruins|fort|archaeological_site)$"]'] },
  widoki: { t: 'Widoki', k: '#0d6f7d', q: ['["tourism"="viewpoint"]', '["natural"~"^(beach|peak|waterfall|cave_entrance)$"]', '["waterway"="waterfall"]'] },
};
const RODZAJ = { hotel: 'hotel', hostel: 'hostel', guest_house: 'pensjonat', motel: 'motel', apartment: 'apartament', chalet: 'domek', camp_site: 'kemping', alpine_hut: 'schronisko', restaurant: 'restauracja', cafe: 'kawiarnia', bar: 'bar', pub: 'pub', ice_cream: 'lody', fast_food: 'szybkie jedzenie', attraction: 'atrakcja', museum: 'muzeum', gallery: 'galeria', zoo: 'zoo', theme_park: 'park rozrywki', aquarium: 'akwarium', castle: 'zamek', monument: 'pomnik', ruins: 'ruiny', fort: 'fort', archaeological_site: 'stanowisko archeologiczne', viewpoint: 'punkt widokowy', beach: 'plaża', peak: 'szczyt', waterfall: 'wodospad', cave_entrance: 'jaskinia' };
const NOCLEGOWE = ['hotel', 'hostel', 'guest_house', 'motel', 'apartment', 'chalet', 'camp_site', 'alpine_hut'];
const LIMIT = 200;
let poiDla = '', poiKat = '', poiNr = 0;
const stanMapy = t => { $('#stanmapy').textContent = t; };
function rysujKategorie() {
  $('#kategorie').innerHTML = Object.entries(POI).map(([k, v]) => `<button type="button" data-kat="${k}" aria-pressed="${k === poiKat}">${v.t}</button>`).join('');
}
function czyscPoi() { poiNr++; poiKat = ''; znalezione.clearLayers(); stanMapy(''); $('#szukacz input').value = ''; rysujKategorie(); }

async function overpass(q) {
  for (const h of ['overpass-api.de', 'overpass.private.coffee']) {
    try {
      const r = await fetch(`https://${h}/api/interpreter`, { method: 'POST', body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(18000) });
      if (r.ok) { const d = await r.json(); if (!d.remark || d.elements.length) return d.elements; }
    } catch { /* próbujemy drugi serwer */ }
  }
  throw new Error();
}
async function szukajKategorii(kat) {
  const { p } = trasaUrl();
  if (mapa.getZoom() < 13) {
    const x = punktPodrozy(p), c = x && mapa.getBounds().contains([x.lat, x.lon]) ? [x.lat, x.lon] : mapa.getCenter();
    mapa.setView(c, 14, { animate: false });
  }
  const nr = ++poiNr, b = mapa.getBounds(), ramka = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(x => x.toFixed(5)).join(',');
  poiKat = kat; rysujKategorie(); stanMapy('Szukam…');
  try {
    const el = await overpass(`[out:json][timeout:15];(${POI[kat].q.map(q => `nwr${q}["name"](${ramka});`).join('')});out center tags ${LIMIT};`);
    if (nr !== poiNr) return;
    const l = el.map(e => {
      const t = e.tags || {}, w = e.center || e;
      return { nazwa: t['name:pl'] || t.name, rodzaj: [t.tourism, t.amenity, t.historic, t.natural, t.waterway].find(r => RODZAJ[r]), lat: w.lat, lon: w.lon, gwiazdki: parseInt(t.stars) || 0,
        adres: [[t['addr:street'] || t['addr:place'], t['addr:housenumber']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', '),
        link: linkOk(t.website || t['contact:website']), tel: t.phone || t['contact:phone'] || '', godziny: t.opening_hours || '', kuchnia: t.cuisine || '' };
    }).filter(x => x.nazwa && maPunkt(x));
    pokazPoi(l, POI[kat].k);
    stanMapy(l.length ? el.length >= LIMIT ? `Pierwsze ${l.length}. Przybliż mapę i szukaj ponownie, żeby zobaczyć resztę.` : `Znalezione: ${l.length}` : 'Nic tu nie ma. Przesuń mapę i szukaj ponownie.');
  } catch { if (nr === poiNr) { znalezione.clearLayers(); poiKat = ''; rysujKategorie(); stanMapy('Serwer map jest teraz przeciążony. Spróbuj za chwilę.'); } }
}
function pokazPoi(l, kolor) {
  znalezione.clearLayers();
  const m = l.map(x => {
    const z = dymek(L.marker([x.lat, x.lon], { icon: ikona(`<span class="poi" style="--k:${kolor}"></span>`, [20, 20]), alt: x.nazwa, kolor }), x.nazwa, RODZAJ[x.rodzaj] || '');
    return z.bindPopup(() => kartaPoi(x), { minWidth: 230, maxWidth: 270, autoPanPaddingTopLeft: [10, 165] }).on('popupopen', () => z.closeTooltip());
  });
  znalezione.addLayers(m);
  return m;
}
function kartaPoi(x) {
  const { p } = trasaUrl(), d = document.createElement('div'), nocleg = NOCLEGOWE.includes(x.rodzaj);
  const q = encodeURIComponent([x.nazwa, x.adres || p.gdzie].filter(Boolean).join(', '));
  const booking = 'https://www.booking.com/searchresults.pl.html?' + new URLSearchParams({ ss: [x.nazwa, p.gdzie].filter(Boolean).join(', '), ...(p.od >= dzis() && p.do > p.od && { checkin: p.od, checkout: p.do }), group_adults: p.osoby });
  d.className = 'karta';
  d.innerHTML = `<h3>${esc(x.nazwa)}</h3><p class="cichy">${esc([RODZAJ[x.rodzaj], x.gwiazdki && ile(x.gwiazdki, 'gwiazdka', 'gwiazdki', 'gwiazdek'), x.kuchnia.replace(/[;_]/g, m => m === ';' ? ', ' : ' ')].filter(Boolean).join(', '))}</p>
    ${x.adres ? `<p>${esc(x.adres)}</p>` : ''}${x.godziny ? `<p>Otwarte: ${esc(x.godziny)}</p>` : ''}${x.tel ? `<p>${esc(x.tel)}</p>` : ''}
    <div class="linki">${nocleg ? `<a href="${esc(booking)}" target="_blank" rel="noopener noreferrer">Ceny na Booking</a>` : ''}<a href="https://www.google.com/maps/search/?api=1&query=${q}" target="_blank" rel="noopener noreferrer">Opinie i zdjęcia w Google</a>${x.link ? `<a href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">Strona</a>` : ''}</div>
    <div class="guziki"><button class="glowny" data-d="${nocleg ? 'nocleg' : 'miejsce'}">${nocleg ? 'Dodaj nocleg' : 'Dodaj miejsce'}</button><button data-d="pomysl">Zapisz na później</button></div>`;
  d.onclick = e => {
    const co = e.target.dataset.d;
    if (!co) return;
    const w = trasaUrl().p, { nazwa, lat, lon, adres, link } = x;
    mapa.closePopup();
    if (co === 'nocleg') formNocleg(w, null, { nazwa, lat, lon, adres, link });
    if (co === 'miejsce') formMiejsce(w, null, dzis() >= w.od && dzis() <= w.do ? dzis() : w.od, { nazwa, lat, lon });
    if (co === 'pomysl') {
      w.pomysly.unshift({ id: nowyId(), nazwa, link: link || `https://www.google.com/maps/search/?api=1&query=${q}`, notatka: [RODZAJ[x.rodzaj], adres].filter(Boolean).join(', '), zrobione: false });
      zapisz(w); rysuj(); powiedz('Zapisane w zakładce Pomysły.');
    }
  };
  return d;
}
$('#kategorie').onclick = e => {
  const k = e.target.dataset.kat;
  if (k) k === poiKat && !$('#stanmapy').querySelector('button') ? czyscPoi() : szukajKategorii(k);
};
mapa.on('dragend zoomend', () => { // po przesunięciu mapy proponujemy nowe szukanie, nie obciążając serwera samoczynnie
  if (!poiKat || $('#stanmapy').textContent === 'Szukam…' || $('#stanmapy button')) return;
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = 'Szukaj w tym miejscu'; b.onclick = () => szukajKategorii(poiKat);
  $('#stanmapy').replaceChildren(b);
});
$('#szukacz').onsubmit = async e => {
  e.preventDefault();
  const q = $('#szukacz input').value.trim(), g = $('#szukacz button');
  if (!q || g.disabled) return;
  const nr = ++poiNr; poiKat = ''; rysujKategorie(); g.disabled = true; stanMapy('Szukam…');
  try {
    const r = await szukajMiejsca(q, mapa.getBounds());
    if (nr !== poiNr) return;
    const l = r.map(x => ({ nazwa: x.name || x.display_name.split(',')[0], rodzaj: x.type, lat: +x.lat, lon: +x.lon, gwiazdki: parseInt(x.extratags?.stars) || 0, adres: x.display_name, link: linkOk(x.extratags?.website || x.extratags?.['contact:website']), tel: x.extratags?.phone || '', godziny: x.extratags?.opening_hours || '', kuchnia: '' }));
    const m = pokazPoi(l, '#d0342c');
    stanMapy(l.length ? (l.length > 1 ? `Znalezione: ${l.length}` : '') : 'Nic nie znalazłem. Dopisz miasto albo sprawdź pisownię.');
    if (l.length === 1) { mapa.setView([l[0].lat, l[0].lon], 16, { animate: false }); znalezione.zoomToShowLayer(m[0], () => m[0].openPopup()); }
    else if (l.length) mapa.fitBounds(l.map(x => [x.lat, x.lon]), { padding: [60, 90], maxZoom: 16 });
  } catch { if (nr === poiNr) stanMapy('Wyszukiwarka nie odpowiada. Spróbuj za chwilę.'); }
  finally { setTimeout(() => { g.disabled = false; }, 1000); }
};
function duzaMapa(tak) {
  document.body.classList.toggle('duza-mapa', tak);
  $('#powieksz').textContent = tak ? 'Zmniejsz mapę' : 'Powiększ mapę';
}
$('#powieksz').onclick = () => duzaMapa(!document.body.classList.contains('duza-mapa'));
addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) duzaMapa(false); });
rysujKategorie();

// Przelot po miejscach w kolejności zwiedzania
let przelotNr = 0;
const przelotTrwa = () => document.body.classList.contains('przelot');
function stopPrzelot() { przelotNr++; stanMapy(''); document.body.classList.remove('przelot'); $('#przelot').textContent = 'Odtwórz trasę'; }
async function przelot(p) {
  if (przelotTrwa()) return stopPrzelot();
  const l = trasaPkt(p), nr = ++przelotNr, czekaj = ms => new Promise(r => setTimeout(r, ms));
  czyscPoi(); document.body.classList.add('przelot'); $('#przelot').textContent = 'Zatrzymaj';
  const spokojnie = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const [i, m] of l.entries()) {
    const cel = [m.lat, m.lon], z = 14;
    if (spokojnie || !i) { mapa.setView(cel, z, { animate: false }); await czekaj(300); }
    else { mapa.flyTo(cel, z, { duration: 2.2 }); await czekaj(2300); }
    if (nr !== przelotNr) return;
    stanMapy(`${i + 1}/${l.length} ${m.nazwa}${m.data ? `, ${dataTxt(m.data, DM)}` : ''}`);
    znaczniki[m.id]?.openTooltip();
    await czekaj(1900);
    if (nr !== przelotNr) return;
    znaczniki[m.id]?.closeTooltip();
  }
  mapa.fitBounds(l.map(m => [m.lat, m.lon]), { padding: [60, 60] }); stanMapy(''); stopPrzelot();
}
$('#przelot').onclick = () => przelot(trasaUrl().p);
function pokazDzien(p, d) {
  const pkt = [...p.miejsca, ...p.zdjecia].filter(x => x.data === d && maPunkt(x)).map(x => [x.lat, x.lon]);
  mapa.fitBounds(pkt, { padding: [70, 110], maxZoom: 15 });
  if (innerWidth < 900) $('#ramka').scrollIntoView({ block: 'start' });
}

/* ---------- pogoda (Open-Meteo) ---------- */
const POGODA = [[0, 'słonecznie'], [2, 'trochę chmur'], [3, 'pochmurno'], [48, 'mgła'], [57, 'mżawka'], [67, 'deszcz'], [77, 'śnieg'], [82, 'przelotny deszcz'], [86, 'śnieg'], [99, 'burza']];
const pogody = new Map();
async function pogoda(p) {
  const x = punktPodrozy(p);
  if (!x) return;
  const max = dodajDni(dzis(), 14), od = p.od, dk = p.do < max ? p.do : max;
  if (od > max) return;
  const klucz = [x.lat.toFixed(2), x.lon.toFixed(2), od, dk].join();
  if (!pogody.has(klucz)) pogody.set(klucz, (async () => {
    const wynik = {}, granica = dodajDni(dzis(), -80); // świeże dni ma prognoza, starsze archiwum
    const pobierz = async (host, a, b) => {
      if (a > b) return;
      const r = await fetch(`https://${host}?` + new URLSearchParams({ latitude: x.lat.toFixed(2), longitude: x.lon.toFixed(2), start_date: a, end_date: b, daily: 'weather_code,temperature_2m_max,temperature_2m_min', timezone: 'auto' }));
      if (!r.ok) throw new Error();
      const d = (await r.json()).daily;
      d.time.forEach((t, i) => { if (d.temperature_2m_max[i] != null) wynik[t] = `${Math.round(d.temperature_2m_min[i])}–${Math.round(d.temperature_2m_max[i])}°C, ${POGODA.find(([k]) => d.weather_code[i] <= k)?.[1] || ''}`.replace(/–-/, ' do -').replace(/, $/, ''); });
    };
    const dzienPrzed = dodajDni(granica, -1);
    await Promise.all([pobierz('archive-api.open-meteo.com/v1/archive', od, dk < dzienPrzed ? dk : dzienPrzed), pobierz('api.open-meteo.com/v1/forecast', od > granica ? od : granica, dk)]);
    return wynik;
  })().catch(() => { pogody.delete(klucz); return {}; }));
  const w = await pogody.get(klucz);
  document.querySelectorAll('[data-pogoda]').forEach(e => { if (trasaUrl().p?.id === p.id) e.textContent = w[e.dataset.pogoda] || ''; });
}

function pokazNaMapie(id) {
  const m = znaczniki[id];
  if (!m) return;
  mapa.setView(m.getLatLng(), Math.max(mapa.getZoom(), 15));
  m.openTooltip();
  if (innerWidth < 900) $('#ramka').scrollIntoView({ block: 'start' });
}

/* ---------- widoki ---------- */
let szukane = '';
const guzikTel = !CHMURA && ['localhost', '127.0.0.1'].includes(location.hostname) ? '<button data-a="telefon">Telefon</button>' : '';
const trasaUrl = () => { const [, w, id, zak] = location.hash.split('/'); return w === 'w' ? { p: podroze.find(x => x.id === id), zak: zak || 'dziennik' } : {}; };

function rysuj() {
  const { p, zak } = trasaUrl();
  const y = scrollY, ak = document.activeElement, pisany = ak?.dataset?.dzien, kursor = ak?.selectionStart, dlg = document.querySelector('dialog[open]');
  document.title = p ? `${p.tytul} – Pamiętnik podróży` : 'Pamiętnik podróży';
  $('#panel').innerHTML = p ? widokPodrozy(p, zak) : widokStart();
  document.querySelectorAll('textarea.wpis').forEach(dopasuj);
  const zakl = $('.zakladki'), akt = $('.zakladki [aria-current]');
  if (p && $('[data-pogoda]')) pogoda(p);
  if ($('#miejsce')) pokazMiejsce();
  if (akt) zakl.scrollLeft = akt.offsetLeft - (zakl.clientWidth - akt.offsetWidth) / 2;
  const t = pisany && !dlg && $(`textarea[data-dzien="${pisany}"]`);
  if (t) { t.focus({ preventScroll: true }); t.setSelectionRange(kursor, kursor); }
  rysujMape(p);
  scrollTo(0, y);
}
const dopasuj = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };

function widokStart() {
  if (!podroze.length) return `<div class="pusto">
    <span class="szlak duzy" style="--t:${KOLORY.czerwony}"></span>
    <h1>Pamiętnik podróży</h1>
    <p>Tu zbierzesz swoje wyjazdy: trasę na mapie, hotele, zdjęcia, koszty i zapiski dzień po dniu.</p>
    <div class="guziki"><button class="glowny" data-a="nowy">Dodaj pierwszy wyjazd</button><button data-a="przyklad">Wczytaj przykład</button>${guzikTel}</div>${stopka()}
  </div>`;
  const byly = podroze.filter(p => p.od <= dzis());
  const krajeSet = new Set(byly.flatMap(kraje).map(k => k.toLowerCase()));
  const dni = byly.reduce((s, p) => s + dniIle({ od: p.od, do: p.do < dzis() ? p.do : dzis() }), 0);
  return `<header class="gora"><h1>Pamiętnik podróży</h1><div class="guziki">${guzikTel}<button class="glowny" data-a="nowy">Dodaj wyjazd</button></div></header>
    ${byly.length ? `<p class="bilans">Za Tobą <b>${ile(byly.length, 'wyjazd', 'wyjazdy', 'wyjazdów')}</b> i <b>${ile(dni, 'dzień', 'dni', 'dni')}</b> w drodze${krajeSet.size ? `, <b>${ile(krajeSet.size, 'kraj', 'kraje', 'krajów')}</b>` : ''}. Razem kosztowały <b>${zl(byly.reduce((s, p) => s + suma(p), 0))}</b>.</p>` : ''}
    ${podroze.length > 4 ? `<input type="search" id="szukaj" placeholder="Szukaj po nazwie, kraju, miejscu, hotelu" aria-label="Szukaj wyjazdu" value="${esc(szukane)}">` : ''}
    ${wspomnienie()}<div id="lista">${lista()}</div>${stopka()}`;
}
const stopka = () => CHMURA ? '<footer class="stopka"><span id="miejsce"></span><button class="maly" data-a="wyloguj">Wyloguj</button></footer>' : '';
async function pokazMiejsce() {
  const d = await api('/api/miejsce').catch(() => null), e = $('#miejsce'), gb = n => (n / 1e9).toLocaleString('pl-PL', { maximumFractionDigits: 1 });
  if (d && e) e.textContent = `Zdjęcia i filmy zajmują ${gb(d.zajete)} z ${gb(d.limit)} GB.`;
}
async function wyloguj() {
  await oproznij();
  if (brudne.size) return powiedz('Najpierw połącz się z internetem, bo masz niewysłane zmiany.', true);
  try { await fetch('/wyloguj', { method: 'POST' }); } catch { return powiedz('Brak internetu.'); }
  for (const k of await caches.keys()) await caches.delete(k);
  for (const r of await navigator.serviceWorker?.getRegistrations() || []) await r.unregister();
  location.replace('/');
}
// Ten sam dzień w poprzednich latach
function wspomnienie() {
  const t = dzis();
  for (const p of [...podroze].sort((a, b) => b.od.localeCompare(a.od))) {
    for (let d = p.od; d <= p.do && d < t; d = dodajDni(d, 1)) {
      if (d.slice(5) !== t.slice(5) || d.slice(0, 4) === t.slice(0, 4)) continue;
      const n = +t.slice(0, 4) - +d.slice(0, 4), f = p.zdjecia.find(z => z.data === d) || okladka(p), w = (p.dni[d] || '').trim();
      return `<a class="wspomnienie" href="#/w/${p.id}">${f ? `<img src="${foto(p, f, 1)}" alt="">` : ''}<span><b>${n === 1 ? 'Rok temu' : ile(n, 'rok', 'lata', 'lat') + ' temu'}: ${esc(p.tytul)}</b>${w ? `<span>${esc(w.length > 140 ? w.slice(0, 140) + '…' : w)}</span>` : ''}</span></a>`;
    }
  }
  return '';
}
async function drukuj(p) {
  const s = document.createElement('div');
  s.id = 'druk'; s.style = styl(p);
  const zdj = l => l.length ? `<div class="dz">${l.map(z => `<figure><img src="${foto(p, z, 1)}" alt=""><figcaption>${esc([z.film && 'film', z.podpis].filter(Boolean).join(': '))}</figcaption></figure>`).join('')}</div>` : '';
  const daty = [...new Set([...Object.keys(p.dni).filter(d => p.dni[d]), ...p.miejsca.map(m => m.data), ...p.zdjecia.map(z => z.data)].filter(Boolean))].sort();
  s.innerHTML = `<h1>${esc(p.tytul)}</h1><p>${esc([p.gdzie, p.kraj].filter(Boolean).join(', '))}<br>${zakres(p.od, p.do)}, ${ile(dniIle(p), 'dzień', 'dni', 'dni')}, ${zl(suma(p))}</p>${p.opis ? `<p class="opis">${esc(p.opis)}</p>` : ''}
    ${daty.map(d => `<h2>${dataTxt(d, { weekday: 'long', ...DM })}</h2>${p.miejsca.filter(m => m.data === d).map(m => `<p><b>${esc(m.nazwa)}</b>${m.notatka ? `: ${esc(m.notatka)}` : ''}</p>`).join('')}${p.dni[d] ? `<p class="opis">${esc(p.dni[d])}</p>` : ''}${zdj(p.zdjecia.filter(z => z.data === d))}`).join('')}
    ${zdj(p.zdjecia.filter(z => !z.data))}
    ${p.noclegi.length ? `<h2>Noclegi</h2>${p.noclegi.map(n => `<p><b>${esc(n.nazwa)}</b>, ${zakres(n.od, n.do)}${n.adres ? `<br>${esc(n.adres)}` : ''}${n.kwota ? `<br>${zl(wPln(n))}` : ''}</p>`).join('')}` : ''}
    ${wszystkieKoszty(p).length ? `<h2>Koszty</h2><table>${wszystkieKoszty(p).sort(poDacie).map(k => `<tr><td>${esc(k.opis)}</td><td>${esc(k.kategoria)}</td><td>${zl(wPln(k))}</td></tr>`).join('')}<tr><td><b>Razem</b></td><td></td><td><b>${zl(suma(p))}</b></td></tr></table>` : ''}
    ${p.notatki.length ? `<h2>Notatki</h2>${p.notatki.map(n => `<p class="opis"><b>${esc(n.tytul)}</b>\n${esc(n.tresc)}</p>`).join('')}` : ''}`;
  $('#druk')?.remove(); document.body.append(s);
  await Promise.all([...s.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  print();
}
function lista() {
  const q = szukane.trim().toLowerCase();
  const pasuje = podroze.filter(p => !q || [p.tytul, p.gdzie, p.kraj, p.opis, p.od, ...p.miejsca.map(m => m.nazwa), ...p.noclegi.map(n => n.nazwa), ...p.pomysly.map(n => n.nazwa), ...p.notatki.flatMap(n => [n.tytul, n.tresc]), ...Object.values(p.dni)].join(' ').toLowerCase().includes(q));
  if (!pasuje.length) return '<p class="cichy">Nic nie pasuje do wyszukiwania.</p>';
  const plany = pasuje.filter(p => p.od > dzis()).sort((a, b) => a.od.localeCompare(b.od));
  const lata = {};
  pasuje.filter(p => p.od <= dzis()).sort((a, b) => b.od.localeCompare(a.od)).forEach(p => (lata[p.od.slice(0, 4)] ||= []).push(p));
  const grupa = (t, l) => `<section class="rok"><h2>${t}</h2><span class="cichy">${ile(l.length, 'wyjazd', 'wyjazdy', 'wyjazdów')}, ${ile(l.reduce((s, p) => s + dniIle(p), 0), 'dzień', 'dni', 'dni')}, ${zl(l.reduce((s, p) => s + suma(p), 0))}</span></section>${l.map(kafel).join('')}`;
  return (plany.length ? grupa('Przed Tobą', plany) : '') + Object.keys(lata).sort().reverse().map(r => grupa(r, lata[r])).join('');
}
function kafel(p) {
  const o = okladka(p), za = roznica(dzis(), p.od);
  return `<a class="kafel" href="#/w/${p.id}" data-zn="${p.id}" style="${styl(p)}">
    <span class="obraz">${o ? `<img src="${foto(p, o, 1)}" alt="" loading="lazy">` : ''}</span>
    <span class="tresc"><strong>${esc(p.tytul)}</strong>
      <span>${esc([p.gdzie, p.kraj].filter(Boolean).join(', '))}</span>
      <span class="cichy">${zakres(p.od, p.do)}${za > 0 ? `, za ${ile(za, 'dzień', 'dni', 'dni')}` : ''}</span>
      <span class="cichy">${ile(dniIle(p), 'dzień', 'dni', 'dni')}${suma(p) ? `, ${zl(suma(p))}` : ''}</span></span></a>`;
}

function widokPodrozy(p, zak) {
  const o = okladka(p), s = suma(p), n = roznica(p.od, p.do);
  const zakl = [['dziennik', 'Dziennik'], ['noclegi', 'Noclegi', p.noclegi.length], ['koszty', 'Koszty'], ['zdjecia', 'Galeria', p.zdjecia.length], ['pomysly', 'Pomysły', p.pomysly.length], ['notatki', 'Notatki', p.notatki.length]];
  const tresc = { dziennik: zakDziennik, noclegi: zakNoclegi, koszty: zakKoszty, zdjecia: zakZdjecia, pomysly: zakPomysly, notatki: zakNotatki }[zak] || zakDziennik;
  return `<article style="${styl(p)}">
    <nav class="powrot"><a href="#/">← Wszystkie wyjazdy</a><div class="guziki"><button data-a="drukuj">Drukuj / PDF</button><button data-a="edytuj">Edytuj wyjazd</button></div></nav>
    ${o ? `<button class="okladka" data-a="foto" data-id="${o.id}" aria-label="Otwórz zdjęcie z okładki"><img src="${foto(p, o, o.film)}" alt="${esc(o.podpis)}"></button>` : ''}
    <header class="naglowek"><span class="szlak"></span><div><h1>${esc(p.tytul)}</h1><p>${esc([p.gdzie, p.kraj].filter(Boolean).join(', '))}</p></div></header>
    <dl class="fakty">
      <div><dt>Kiedy</dt><dd>${zakres(p.od, p.do)}</dd></div>
      <div><dt>Na ile</dt><dd>${ile(n + 1, 'dzień', 'dni', 'dni')}${n ? `, ${ile(n, 'noc', 'noce', 'nocy')}` : ''}</dd></div>
      <div><dt>Osoby</dt><dd>${p.osoby}</dd></div>
      <div><dt>Koszt</dt><dd>${zl(s)}</dd></div>
      ${dlugosc(p) >= 1 ? `<div><dt>Trasa w linii prostej</dt><dd>${Math.round(dlugosc(p)).toLocaleString('pl-PL')} km</dd></div>` : ''}
    </dl>
    ${p.opis ? `<p class="opis">${esc(p.opis)}</p>` : ''}
    <nav class="zakladki">${zakl.map(([k, t, i]) => `<a href="#/w/${p.id}/${k}" ${k === zak ? 'aria-current="page"' : ''}>${t}${i ? ` <small>${i}</small>` : ''}</a>`).join('')}</nav>
    ${tresc(p)}</article>`;
}

function zakDziennik(p) {
  const daty = new Set();
  for (let d = p.od; d <= p.do; d = dodajDni(d, 1)) daty.add(d);
  [...p.miejsca, ...p.zdjecia].forEach(x => x.data && daty.add(x.data));
  Object.keys(p.dni).forEach(d => p.dni[d] && daty.add(d));
  const nr = new Map(miejscaPoKolei(p).filter(maPunkt).map((m, i) => [m.id, i + 1]));
  const miejsce = m => `<li class="miejsce" data-zn="${m.id}">
    <button class="nazwa" data-a="${maPunkt(m) ? 'mapa' : 'e-miejsce'}" data-id="${m.id}">${nr.has(m.id) ? `<span class="numer">${nr.get(m.id)}</span>` : '<span class="numer pusty"></span>'}${esc(m.nazwa)}</button>
    <button class="maly" data-a="e-miejsce" data-id="${m.id}" aria-label="Edytuj: ${esc(m.nazwa)}">Edytuj</button>
    ${m.notatka ? `<p>${esc(m.notatka)}</p>` : ''}</li>`;
  const bezDaty = { m: p.miejsca.filter(m => !m.data), z: p.zdjecia.filter(z => !z.data) };
  return [...daty].sort().map(d => {
    const nrDnia = roznica(p.od, d) + 1, poza = d < p.od || d > p.do;
    const wydane = p.koszty.filter(k => k.data === d).reduce((s, k) => s + wPln(k), 0);
    const m = p.miejsca.filter(x => x.data === d), z = p.zdjecia.filter(x => x.data === d);
    const hotele = p.noclegi.filter(h => h.od <= d && d <= h.do).map(h =>
      `<li><button class="hotel" data-a="e-nocleg" data-id="${h.id}">${d === h.od ? 'Zameldowanie' : d === h.do ? 'Wymeldowanie' : 'Nocleg'}: ${esc(h.nazwa)}</button></li>`);
    return `<section class="dzien"><div class="data"><b>${+d.slice(8)}</b><span>${dataTxt(d, { month: 'short' })}<br>${dataTxt(d, { weekday: 'short' })}</span></div>
      <div class="wnetrze"><h3>${poza ? 'Poza terminem wyjazdu' : `Dzień ${nrDnia}`}${wydane ? `<span class="cichy">wydane ${zl(wydane)}</span>` : ''}<span class="cichy" data-pogoda="${poza ? '' : d}"></span></h3>
      ${hotele.length || m.length ? `<ul>${hotele.join('')}${m.map(miejsce).join('')}</ul>` : ''}
      <textarea class="wpis" data-dzien="${d}" rows="1" placeholder="Co się działo?" aria-label="Zapiski, ${dataTxt(d, DM)}">${esc(p.dni[d])}</textarea>
      ${z.length ? siatka(p, z) : ''}
      <div class="dodaj"><button data-a="n-miejsce" data-d="${d}">+ miejsce</button><button data-a="n-koszt" data-d="${d}">+ koszt</button><button data-a="n-foto" data-d="${d}">+ zdjęcia i filmy</button>${[...m, ...z].some(maPunkt) ? `<button data-a="dzien-mapa" data-d="${d}">Pokaż dzień na mapie</button>` : ''}</div></div></section>`;
  }).join('') + (bezDaty.m.length || bezDaty.z.length ? `<section class="dzien"><div class="data"><b>?</b></div><div class="wnetrze"><h3>Bez daty</h3><ul>${bezDaty.m.map(miejsce).join('')}</ul>${siatka(p, bezDaty.z)}</div></section>` : '');
}
const siatka = (p, z) => `<div class="siatka">${z.map(f => `<button data-a="foto" data-id="${f.id}"><img src="${foto(p, f, 1)}" alt="${esc(f.podpis || (f.film ? 'Film' : 'Zdjęcie'))}" loading="lazy">${f.film ? '<span class="graj"></span>' : ''}</button>`).join('')}</div>`;

function zakNoclegi(p) {
  return `<div class="pasek"><button class="glowny" data-a="n-nocleg">Dodaj nocleg</button></div>` + ([...p.noclegi].sort((a, b) => a.od.localeCompare(b.od)).map(n => {
    const nocy = roznica(n.od, n.do);
    return `<section class="nocleg" data-zn="${n.id}"><header><h3>${esc(n.nazwa)}</h3>${n.ocena ? `<span class="ocena" aria-label="Ocena ${n.ocena} na 5">${'★'.repeat(n.ocena)}<i>${'★'.repeat(5 - n.ocena)}</i></span>` : ''}</header>
      ${n.adres ? `<p>${esc(n.adres)}</p>` : ''}
      <p class="cichy">${zakres(n.od, n.do)}, ${ile(nocy, 'noc', 'noce', 'nocy')}</p>
      ${n.kwota ? `<p><b>${kwotaTxt(n.kwota, n.waluta)}</b>${n.waluta !== 'PLN' ? ` (${zl(wPln(n))})` : ''}${nocy > 1 ? ` <span class="cichy">${zl(wPln(n) / nocy)} za noc</span>` : ''}</p>` : ''}
      ${n.notatka ? `<p class="opis">${esc(n.notatka)}</p>` : ''}
      <div class="dodaj">${maPunkt(n) ? `<button data-a="mapa" data-id="${n.id}">Pokaż na mapie</button>` : ''}${linkOk(n.link) ? `<a href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">Strona hotelu</a>` : ''}<button data-a="e-nocleg" data-id="${n.id}">Edytuj</button></div></section>`;
  }).join('') || '<p class="cichy">Dodaj hotel, apartament albo kemping. Cena noclegu sama doliczy się do kosztów.</p>');
}

function zakKoszty(p) {
  const l = wszystkieKoszty(p).sort(poDacie), s = suma(p), kat = {};
  l.forEach(k => kat[k.kategoria] = (kat[k.kategoria] || 0) + wPln(k));
  const kol = Object.entries(kat).sort((a, b) => b[1] - a[1]), max = kol[0]?.[1] || 1;
  return `<div class="pasek"><button class="glowny" data-a="n-koszt">Dodaj koszt</button></div>
    ${!l.length ? '<p class="cichy">Wpisz bilety, jedzenie, wejściówki. Obce waluty przeliczę po kursie NBP z dnia wydatku.</p>' : `
    <p class="bilans">Razem <b>${zl(s)}</b>, czyli <b>${zl(s / dniIle(p))}</b> na dzień${p.osoby > 1 ? ` i <b>${zl(s / p.osoby)}</b> na osobę` : ''}.${p.budzet ? ` Budżet ${zl(p.budzet)}: ${s > p.budzet ? `przekroczony o <b>${zl(s - p.budzet)}</b>` : `zostało <b>${zl(p.budzet - s)}</b>`}.` : ''}</p>
    <div class="slupki">${kol.map(([k, v]) => `<div><span>${esc(k)}</span><span class="tor"><i style="width:${v / max * 100}%"></i></span><b>${zl(v)}</b><small>${Math.round(v / s * 100)}%</small></div>`).join('')}</div>
    <ul class="wydatki">${l.map(k => `<li><button data-a="${k.nocleg ? 'e-nocleg' : 'e-koszt'}" data-id="${k.id}"><span class="cichy">${k.data ? dataTxt(k.data, { day: 'numeric', month: 'short' }) : ''}</span><span>${esc(k.opis)}<small>${esc(k.kategoria)}</small></span><span class="kw">${zl(wPln(k))}${k.waluta !== 'PLN' ? `<small>${kwotaTxt(k.kwota, k.waluta)}</small>` : ''}</span></button></li>`).join('')}</ul>`}`;
}
function zakZdjecia(p) {
  return `<div class="pasek"><button class="glowny" data-a="n-foto">Dodaj zdjęcia i filmy</button></div>${p.zdjecia.length ? `<div class="duza">${siatka(p, [...p.zdjecia].sort(poDacie))}</div>` : '<p class="cichy">Na komputerze możesz też przeciągnąć pliki na tę stronę. Jeśli zdjęcia mają zapisaną datę i miejsce, same trafią na właściwy dzień i na mapę.</p>'}`;
}

const serwis = u => { try { const h = new URL(u).hostname.replace(/^(www|m|vm|vt)\./, ''); return { 'tiktok.com': 'TikTok', 'instagram.com': 'Instagram', 'youtube.com': 'YouTube', 'youtu.be': 'YouTube', 'facebook.com': 'Facebook', 'pinterest.com': 'Pinterest', 'pin.it': 'Pinterest' }[h] || h; } catch { return ''; } };
function zakPomysly(p) {
  const l = [...p.pomysly].sort((a, b) => !!a.zrobione - !!b.zrobione);
  return `<form class="szybki" data-f="pomysl"><input name="t" required placeholder="Wklej link albo wpisz pomysł" aria-label="Link lub pomysł" autocomplete="off"><button class="glowny">Dodaj</button></form>
    ${l.map(x => `<section class="pomysl ${x.zrobione ? 'zrobione' : ''}">
      <label class="ptak"><input type="checkbox" data-pomysl="${x.id}" ${x.zrobione ? 'checked' : ''} aria-label="Zaliczone: ${esc(x.nazwa)}"></label>
      ${x.mini ? `<img src="/zdjecia/${p.id}/${esc(x.mini)}" alt="" loading="lazy">` : ''}
      <div><h3>${esc(x.nazwa)}</h3>${x.notatka ? `<p class="opis">${esc(x.notatka)}</p>` : ''}
      <div class="dodaj">${x.film?.typ === 'youtube' ? `<button data-a="odtworz" data-id="${x.id}">Odtwórz</button>` : ''}${linkOk(x.link) ? `<a href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">Otwórz ${esc(serwis(x.link))}</a>` : ''}<button data-a="e-pomysl" data-id="${x.id}">Edytuj</button></div></div></section>`).join('')
    || '<p class="cichy">Zbieraj tu viralowe miejscówki i filmiki: rolki z TikToka, Instagrama i YouTube, knajpy, kadry do powtórzenia. Odhaczaj to, co już zaliczone.</p>'}`;
}
function zakNotatki(p) {
  return `<div class="pasek"><button class="glowny" data-a="n-notatka">Dodaj notatkę</button></div>${[...p.notatki].reverse().map(n => `<section class="nocleg">${n.tytul ? `<h3>${esc(n.tytul)}</h3>` : ''}<p class="opis">${esc(n.tresc)}</p><div class="dodaj"><button data-a="e-notatka" data-id="${n.id}">Edytuj</button></div></section>`).join('')
    || '<p class="cichy">Miejsce na wszystko, co nie pasuje do konkretnego dnia: lista rzeczy do spakowania, numery rezerwacji, rady na następny raz.</p>'}`;
}
async function dodajPomysl(p, tekst) {
  const link = tekst.match(/https?:\/\/\S+/i)?.[0] || '', reszta = tekst.replace(link, '').trim();
  const x = { id: nowyId(), nazwa: reszta || (link ? `Link: ${serwis(link)}` : tekst), link, notatka: '', zrobione: false };
  p.pomysly.unshift(x); rysuj(); await zapisz(p);
  if (!link) return;
  const d = await api(`/api/podroze/${p.id}/link`, { method: 'POST', body: JSON.stringify({ link }) }).catch(() => ({}));
  const cel = podroze.find(w => w.id === p.id), y = cel?.pomysly.find(w => w.id === x.id);
  if (!y || !Object.keys(d).length) return;
  if (d.nazwa && !reszta && y.nazwa === x.nazwa) y.nazwa = d.nazwa;
  if (d.film) y.film = d.film;
  if (d.mini) y.mini = d.mini;
  zapisz(cel);
  if (!document.activeElement?.matches('textarea') && !document.querySelector('dialog[open]')) rysuj();
}
function odtworz(x) {
  const dlg = $('#podglad'), id = encodeURIComponent(x.film.id);
  dlg.innerHTML = `<div class="kadr"><iframe title="${esc(x.nazwa)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1"></iframe></div><div class="podpis"><button class="zam">Zamknij</button></div>`;
  $('.zam', dlg).onclick = () => dlg.close();
  dlg.onkeydown = null; dlg.onclose = () => { dlg.innerHTML = ''; };
  dlg.showModal();
}
async function pokazTelefon() {
  const dlg = $('#telefon');
  let l;
  try { l = (await api('/api/telefon')).adresy; } catch (e) { return powiedz(e.message, true); }
  const kod = u => { const q = qrcode(0, 'M'); q.addData(u); q.make(); return q.createSvgTag({ cellSize: 6, margin: 12, scalable: true }); };
  dlg.innerHTML = `<h2>Pamiętnik na telefonie</h2>${l.length ? `<ol><li>Połącz telefon z tym samym Wi-Fi co komputer.</li><li>Zeskanuj kod aparatem i otwórz link.</li><li>Dodaj stronę do zakładek, żeby łatwo wracać.</li></ol>
    <div class="qr"></div>${l.length > 1 ? `<label>Nie działa? Spróbuj innego adresu <select>${l.map(u => `<option value="${esc(u)}">${esc(new URL(u).host)}</option>`).join('')}</select></label>` : ''}
    <p class="cichy">Komputer musi być włączony, a czarne okno otwarte. Kod daje pełny dostęp do pamiętnika, więc nie wysyłaj go obcym.</p>` : '<p>Komputer nie jest połączony z siecią. Włącz Wi-Fi i spróbuj ponownie.</p>'}<div class="guziki"><button class="glowny">Gotowe</button>${l.length ? '<button class="usun">Odłącz wszystkie telefony</button>' : ''}</div>`;
  if (l.length) $('.qr', dlg).innerHTML = kod(l[0]);
  if ($('select', dlg)) $('select', dlg).onchange = e => { $('.qr', dlg).innerHTML = kod(e.target.value); };
  $('.glowny', dlg).onclick = () => dlg.close();
  if ($('.usun', dlg)) $('.usun', dlg).onclick = async () => {
    try { await api('/api/telefon', { method: 'POST' }); } catch (e) { return powiedz(e.message, true); }
    dlg.close(); await pokazTelefon(); powiedz('Telefony odłączone. Stary kod już nie działa.');
  };
  dlg.showModal();
}

/* ---------- formularze ---------- */
async function kursNbp(waluta, data) {
  if (waluta === 'PLN') return 1;
  const kon = data && data < dzis() ? data : dzis();
  for (const t of ['a', 'b']) {
    const r = await fetch(`https://api.nbp.pl/api/exchangerates/rates/${t}/${waluta}/${dodajDni(kon, -20)}/${kon}/?format=json`);
    if (r.ok) return (await r.json()).rates.at(-1).mid;
  }
  throw new Error('brak kursu');
}
async function szukajMiejsca(q, obok) { // obok: najpierw wyniki z tej okolicy, potem reszta świata
  const r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ format: 'jsonv2', q, limit: 6, addressdetails: 1, extratags: 1, 'accept-language': 'pl', ...(obok && { viewbox: obok.toBBoxString() }) }));
  if (!r.ok) throw new Error();
  return r.json();
}

function formularz({ tytul, pola, dane, zapisz: naZapis, usun, usunTxt }) {
  const dlg = $('#formularz');
  let punkt = maPunkt(dane) ? { lat: dane.lat, lon: dane.lon } : null, mini, kursReczny = !!dane.kurs && dane.waluta !== 'PLN', kursNr = 0;
  const opt = (l, v) => l.map(o => { const [w, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(w)}" ${w === v ? 'selected' : ''}>${esc(t)}</option>`; }).join('');
  const pole = f => {
    const v = dane[f.k], r = f.req ? 'required' : '';
    if (f.typ === 'kwota') return `<div class="trzy"><label>${f.l}<input name="kwota" type="number" step="0.01" min="0" ${r} value="${esc(dane.kwota)}"></label><label>Waluta<select name="waluta">${opt(WALUTY, dane.waluta || 'PLN')}</select></label><label class="kurs">Kurs w zł<input name="kurs" type="number" step="any" min="0" value="${esc(dane.kurs || 1)}"></label></div><p class="cichy przelicz" aria-live="polite"></p>`;
    if (f.typ === 'miejsce') return `<fieldset><legend>${f.l}</legend><div class="szukacz"><input type="text" class="q" placeholder="Wpisz nazwę lub adres" aria-label="Szukaj na mapie"><button type="button" class="szukaj">Szukaj</button></div><ul class="wyniki"></ul><div class="minimapa"></div><p class="cichy stan"></p></fieldset>`;
    if (f.typ === 'kolor') return `<fieldset><legend>${f.l}</legend><div class="kolory">${Object.entries(KOLORY).map(([k, h]) => `<label title="${k}"><input type="radio" name="kolor" value="${k}" aria-label="${k.replace('zolty', 'żółty')}" ${k === v ? 'checked' : ''}><span class="szlak" style="--t:${h}"></span></label>`).join('')}</div></fieldset>`;
    if (f.typ === 'wybor') return `<label>${f.l}<select name="${f.k}">${opt(f.opcje, v)}</select></label>`;
    if (f.typ === 'opis') return `<label>${f.l}<textarea name="${f.k}" rows="${f.wiersze || 3}">${esc(v)}</textarea></label>`;
    return `<label>${f.l}<input name="${f.k}" type="${f.typ || 'text'}" ${r} ${f.typ === 'number' ? `min="${f.min ?? 0}" step="1"` : ''} placeholder="${esc(f.ph)}" value="${esc(v)}"></label>`;
  };
  dlg.innerHTML = `<form><h2>${esc(tytul)}</h2>${pola.map(g => Array.isArray(g) ? `<div class="obok">${g.map(pole).join('')}</div>` : pole(g)).join('')}
    <p class="blad" role="alert"></p><footer>${usun ? `<button type="button" class="usun">${usunTxt || 'Usuń'}</button>` : ''}<span></span><button type="button" class="anuluj">Anuluj</button><button class="glowny">Zapisz</button></footer></form>`;
  const f = $('form', dlg), el = n => f.elements[n], blad = t => { $('.blad', f).textContent = t; };
  const zamknij = () => dlg.close();
  dlg.onclose = () => { mini?.remove(); mini = null; dlg.innerHTML = ''; };
  $('.anuluj', f).onclick = zamknij;
  if (usun) $('.usun', f).onclick = e => {
    if (e.target.dataset.pewny) { zamknij(); usun(); } else { e.target.dataset.pewny = 1; e.target.textContent = 'Na pewno usunąć?'; }
  };
  dlg.showModal();

  if (el('waluta')) {
    const dataEl = el('data') || el('od');
    const pokaz = () => {
      const obca = el('waluta').value !== 'PLN';
      $('.kurs', f).hidden = !obca;
      const w = el('kwota').value * el('kurs').value;
      $('.przelicz', f).textContent = obca && w ? `To około ${zl(w)}.` : '';
    };
    const pobierz = async () => {
      const w = el('waluta').value, nr = ++kursNr;
      if (w === 'PLN') { el('kurs').value = 1; return pokaz(); }
      if (kursReczny) return pokaz();
      el('kurs').value = ''; pokaz();
      try {
        const k = await kursNbp(w, dataEl.value);
        if (nr === kursNr && !kursReczny) { el('kurs').value = k; pokaz(); }
      } catch { if (nr === kursNr && dlg.open) $('.przelicz', f).textContent = 'Nie udało się pobrać kursu z NBP. Wpisz go ręcznie.'; }
    };
    el('waluta').onchange = () => { kursReczny = false; pobierz(); };
    dataEl.addEventListener('change', pobierz);
    el('kurs').oninput = () => { kursReczny = true; pokaz(); };
    el('kwota').oninput = pokaz;
    pokaz();
  }

  const mm = $('.minimapa', f);
  if (mm) {
    const start = punkt || dane._srodek;
    mini = L.map(mm).setView(start ? [start.lat, start.lon] : [50, 15], punkt ? 13 : start ? 10 : 3);
    L.tileLayer(TILE, TILE_O).addTo(mini);
    let pin;
    const ustaw = (lat, lon, zoom) => {
      punkt = { lat: +lat, lon: +lon };
      pin?.remove();
      pin = L.marker([lat, lon], { icon: ikona('<span class="pin"></span>', [22, 22]) }).addTo(mini);
      if (zoom) mini.setView([lat, lon], zoom);
      $('.stan', f).innerHTML = 'Punkt zaznaczony. <button type="button" class="maly">Usuń punkt</button>';
      $('.stan button', f).onclick = brak;
    };
    const brak = () => { punkt = null; pin?.remove(); $('.stan', f).textContent = 'Wyszukaj albo kliknij punkt na mapie.'; };
    punkt ? ustaw(punkt.lat, punkt.lon) : brak();
    mini.on('click', e => { const p = e.latlng.wrap(); ustaw(p.lat, p.lng); });
    const q = $('.q', f), wyn = $('.wyniki', f), guzik = $('.szukaj', f);
    const szukaj = async () => {
      const t = q.value.trim() || el('gdzie')?.value.trim() || el('adres')?.value.trim() || el('nazwa')?.value.trim();
      if (!t || guzik.disabled) return;
      q.value = t; guzik.disabled = true; wyn.innerHTML = '<li class="cichy">Szukam…</li>';
      try {
        const r = await szukajMiejsca(t, dane._srodek && mini.getBounds());
        wyn.innerHTML = r.length ? '' : '<li class="cichy">Nic nie znalazłem. Spróbuj dopisać miasto albo kliknij na mapie.</li>';
        r.forEach(x => {
          const li = document.createElement('li'), b = document.createElement('button');
          b.type = 'button'; b.textContent = x.display_name;
          b.onclick = () => {
            ustaw(x.lat, x.lon, x.place_rank > 25 ? 16 : x.place_rank > 12 ? 12 : 6); wyn.innerHTML = '';
            const nazwa = x.name || x.display_name.split(',')[0];
            for (const n of ['nazwa', 'gdzie']) if (el(n) && !el(n).value) el(n).value = nazwa;
            if (el('kraj') && !el('kraj').value) el('kraj').value = x.address?.country || '';
            if (el('adres') && !el('adres').value) el('adres').value = x.display_name;
            if (el('link') && !el('link').value) el('link').value = linkOk(x.extratags?.website || x.extratags?.['contact:website']);
          };
          li.append(b); wyn.append(li);
        });
      } catch { wyn.innerHTML = '<li class="cichy">Wyszukiwarka nie odpowiada. Kliknij miejsce na mapie.</li>'; }
      setTimeout(() => { guzik.disabled = false; }, 1000); // limit OpenStreetMap: 1 zapytanie na sekundę
    };
    guzik.onclick = szukaj;
    q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); szukaj(); } };
  }

  f.onsubmit = e => {
    e.preventDefault();
    const w = {};
    for (const x of pola.flat()) {
      if (x.typ === 'miejsce') { w.lat = punkt?.lat ?? null; w.lon = punkt?.lon ?? null; continue; }
      if (x.typ === 'kwota') {
        w.kwota = el('kwota').value === '' ? null : +el('kwota').value; w.waluta = el('waluta').value; w.kurs = w.waluta === 'PLN' ? 1 : +el('kurs').value;
        if (w.kwota && !w.kurs) return blad('Wpisz kurs waluty.');
        continue;
      }
      const v = el(x.k).value.trim();
      if (x.req && !v) return blad(`Uzupełnij pole „${x.l}”.`);
      w[x.k] = x.typ === 'number' || x.k === 'ocena' ? (v === '' ? null : +v) : v;
    }
    if (w.od && w.do && w.do < w.od) return blad('Data końca jest wcześniejsza niż początku.');
    if (w.od && w.do && roznica(w.od, w.do) > 730) return blad('Wyjazd może trwać najwyżej dwa lata. Sprawdź rok w datach.');
    zamknij(); naZapis(w);
  };
}

function formPodroz(p) {
  const nowa = !p;
  formularz({
    tytul: nowa ? 'Nowy wyjazd' : 'Edytuj wyjazd',
    dane: p || { osoby: 2, kolor: Object.keys(KOLORY)[podroze.length % 5] },
    pola: [{ k: 'tytul', l: 'Tytuł', req: 1, ph: 'np. Majówka w Lizbonie' },
      [{ k: 'od', l: 'Od', typ: 'date', req: 1 }, { k: 'do', l: 'Do', typ: 'date', req: 1 }],
      { typ: 'miejsce', l: 'Miejsce na mapie' },
      [{ k: 'gdzie', l: 'Miasto lub region' }, { k: 'kraj', l: 'Kraj (kilka po przecinku)' }],
      [{ k: 'osoby', l: 'Ile osób', typ: 'number', min: 1, req: 1 }, { k: 'budzet', l: 'Budżet w zł', typ: 'number' }],
      { k: 'opis', l: 'Kilka słów o wyjeździe', typ: 'opis' }, { k: 'kolor', l: 'Kolor szlaku', typ: 'kolor' }],
    zapisz: w => {
      if (nowa) { p = { id: nowyId(), rev: 0, dni: {}, miejsca: [], noclegi: [], koszty: [], zdjecia: [], pomysly: [], notatki: [], okladka: null, ...w }; podroze.push(p); location.hash = '#/w/' + p.id; }
      else Object.assign(p, w);
      zapisz(p); rysuj();
    },
    usunTxt: 'Usuń wyjazd',
    usun: nowa ? null : async () => {
      brudne.delete(p.id); await zapisTrwa;
      try { await api('/api/podroze/' + p.id, { method: 'DELETE' }); } catch (e) { return powiedz('Nie usunięto. ' + e.message, true); }
      podroze = podroze.filter(x => x !== p); location.hash = '#/'; rysuj();
      wyslane(p.id); powiedz(CHMURA ? 'Wyjazd usunięty.' : 'Wyjazd przeniesiony do folderu dane/_kosz.');
    },
  });
}
const wLiscie = (p, klucz, x) => ({
  zapisz: w => { if (x) Object.assign(x, w); else p[klucz].push({ id: nowyId(), ...w }); zapisz(p); rysuj(); },
  usun: x ? () => { p[klucz] = p[klucz].filter(y => y !== x); zapisz(p); rysuj(); } : null,
});
const formMiejsce = (p, m, d, z) => formularz({
  tytul: m ? 'Edytuj miejsce' : 'Nowe miejsce', dane: { ...(m || { data: d, ...z }), _srodek: punktPodrozy(p) },
  pola: [{ typ: 'miejsce', l: 'Gdzie to jest' }, { k: 'nazwa', l: 'Nazwa', req: 1 }, { k: 'data', l: 'Kiedy', typ: 'date' }, { k: 'notatka', l: 'Notatka', typ: 'opis' }], ...wLiscie(p, 'miejsca', m),
});
const formNocleg = (p, n, z) => formularz({
  tytul: n ? 'Edytuj nocleg' : 'Nowy nocleg', dane: { ...(n || { od: p.od, do: p.do, ...z }), _srodek: punktPodrozy(p) },
  pola: [{ typ: 'miejsce', l: 'Znajdź hotel' }, { k: 'nazwa', l: 'Nazwa hotelu', req: 1 }, [{ k: 'od', l: 'Zameldowanie', typ: 'date', req: 1 }, { k: 'do', l: 'Wymeldowanie', typ: 'date', req: 1 }],
    { typ: 'kwota', l: 'Cena za cały pobyt' }, { k: 'adres', l: 'Adres' },
    [{ k: 'ocena', l: 'Ocena', typ: 'wybor', opcje: [['', 'bez oceny'], [5, '5 – świetny'], [4, '4 – dobry'], [3, '3 – w porządku'], [2, '2 – słaby'], [1, '1 – nigdy więcej']] }, { k: 'link', l: 'Link', typ: 'url', ph: 'https://' }],
    { k: 'notatka', l: 'Notatka', typ: 'opis' }], ...wLiscie(p, 'noclegi', n),
});
const formKoszt = (p, k, d) => formularz({
  tytul: k ? 'Edytuj koszt' : 'Nowy koszt', dane: k || { data: d || (dzis() >= p.od && dzis() <= p.do ? dzis() : p.od), kategoria: 'Jedzenie', waluta: 'PLN' },
  pola: [{ k: 'opis', l: 'Na co', req: 1, ph: 'np. bilety lotnicze' }, { typ: 'kwota', l: 'Kwota', req: 1 }, [{ k: 'kategoria', l: 'Kategoria', typ: 'wybor', opcje: KATEGORIE }, { k: 'data', l: 'Data', typ: 'date' }]], ...wLiscie(p, 'koszty', k),
});

const formPomysl = (p, x) => formularz({ tytul: 'Edytuj pomysł', dane: x, pola: [{ k: 'nazwa', l: 'Nazwa', req: 1 }, { k: 'link', l: 'Link', typ: 'url', ph: 'https://' }, { k: 'notatka', l: 'Notatka', typ: 'opis' }],
  ...wLiscie(p, 'pomysly', x), zapisz: w => { if (w.link !== x.link) { delete x.film; delete x.mini; } Object.assign(x, w); zapisz(p); rysuj(); } });
const formNotatka = (p, n) => formularz({ tytul: n ? 'Edytuj notatkę' : 'Nowa notatka', dane: n || {}, pola: [{ k: 'tytul', l: 'Tytuł' }, { k: 'tresc', l: 'Treść', typ: 'opis', req: 1, wiersze: 9 }], ...wLiscie(p, 'notatki', n) });

/* ---------- zdjęcia i filmy ---------- */
// Czyta z JPEG-a datę wykonania i współrzędne GPS (EXIF).
function exif(buf) {
  const v = new DataView(buf), w = {};
  try {
    if (v.getUint16(0) !== 0xFFD8) return w;
    let o = 2;
    while (v.getUint16(o) !== 0xFFE1 || v.getUint32(o + 4) !== 0x45786966) {
      if (v.getUint8(o) !== 0xFF || v.getUint16(o) === 0xFFDA) return w;
      o += 2 + v.getUint16(o + 2);
    }
    const t = o + 10, le = v.getUint16(t) === 0x4949, u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
    const ifd = p => { const m = {}; for (let i = 0, n = u16(p); i < n; i++) m[u16(p + 2 + i * 12)] = p + 2 + i * 12; return m; };
    const txt = (e, n) => { const ln = u32(e + 4), p = ln > 4 ? t + u32(e + 8) : e + 8; return String.fromCharCode(...new Uint8Array(buf, p, Math.min(ln, n))); };
    const ulamki = e => { const p = t + u32(e + 8); return [0, 8, 16].map(i => u32(p + i) / (u32(p + i + 4) || 1)); };
    const g = ifd(t + u32(t + 4));
    const s = g[0x8769] ? ifd(t + u32(g[0x8769] + 8)) : {};
    const d = s[0x9003] || g[0x0132];
    if (d) { const x = txt(d, 10).replace(/:/g, '-'); if (/^(19|20)\d\d-\d\d-\d\d$/.test(x) && !isNaN(naMs(x))) w.data = x; }
    if (g[0x8825]) {
      const q = ifd(t + u32(g[0x8825] + 8));
      if (q[1] && q[2] && q[3] && q[4]) {
        const st = (e, r, minus) => { const [a, b, c] = ulamki(e); return (a + b / 60 + c / 3600) * (txt(r, 1) === minus ? -1 : 1); };
        const lat = st(q[2], q[1], 'S'), lon = st(q[4], q[3], 'W');
        if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) Object.assign(w, { lat, lon });
      }
    }
  } catch { /* uszkodzony EXIF: zostaje to, co udało się odczytać */ }
  return w;
}
async function miniatura(plik) {
  const b = await createImageBitmap(plik), s = Math.min(1, 720 / Math.min(b.width, b.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(b.width * s)); c.height = Math.max(1, Math.round(b.height * s));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close();
  return new Promise((ok, zle) => c.toBlob(o => o ? ok(o) : zle(new Error('miniatura')), 'image/jpeg', .82));
}
const ROZSZ = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
const ROZSZ_FILM = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/x-m4v': 'm4v', 'video/webm': 'webm' };
const zPlotna = (c, q) => new Promise((ok, zle) => c.toBlob(o => o ? ok(o) : zle(new Error('nie da się otworzyć')), 'image/jpeg', q));
// HEIC: Safari umie go otworzyć, więc zapisujemy zwykły JPG w pełnym rozmiarze.
async function naJpg(plik) {
  const b = await createImageBitmap(plik), c = document.createElement('canvas');
  c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); b.close();
  return zPlotna(c, .92);
}
// Klatka z początku filmu; gdy przeglądarka nie zna kodeka, zostaje ciemne tło.
async function klatka(plik) {
  const v = document.createElement('video'), url = URL.createObjectURL(plik), c = document.createElement('canvas');
  c.width = 720; c.height = 720;
  const czekaj = (n, ms) => new Promise((ok, zle) => { v.addEventListener(n, ok, { once: true }); v.addEventListener('error', zle, { once: true }); setTimeout(zle, ms); });
  try {
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    const gotowe = czekaj('loadeddata', 8000); v.src = url; v.load(); await gotowe;
    const skok = czekaj('seeked', 5000); v.currentTime = Math.min(1, (v.duration || 0) / 2); await skok;
    const s = Math.min(1, 720 / Math.min(v.videoWidth, v.videoHeight));
    c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  } catch { const x = c.getContext('2d'); x.fillStyle = '#26302b'; x.fillRect(0, 0, c.width, c.height); }
  finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
  return zPlotna(c, .82);
}
const wyslijRaz = (url, plik, postep) => new Promise((ok, zle) => { // XHR, bo fetch nie podaje postępu
  const x = new XMLHttpRequest();
  x.open('PUT', url);
  x.upload.onprogress = e => e.lengthComputable && postep(Math.floor(e.loaded / e.total * 100));
  x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* brak opisu */ } if (x.status === 200) return ok(d); zle(Object.assign(new Error(d.blad || 'błąd wysyłania'), { kod: x.status })); };
  x.onerror = () => zle(new Error('przerwane połączenie'));
  x.send(plik);
});
// Słaby zasięg: ponawiamy sam nieudany kawałek zamiast całego filmu.
async function wytrwale(f) {
  for (let i = 0; ; i++) {
    try { return await f(); } catch (e) { if (i >= 5 || (e.kod && e.kod < 500) || e.kod === 507) throw e; await new Promise(r => setTimeout(r, 1000 * 2 ** i)); }
  }
}
const KAWALEK = 10 * 1024 * 1024;
async function wyslij(url, plik, postep) {
  if (!CHMURA) return wyslijRaz(url, plik, postep);
  if (plik.size <= KAWALEK * 2) return wytrwale(() => wyslijRaz(url, plik, postep));
  const { upload } = await wytrwale(() => api(`${url}?start=${plik.size}`, { method: 'POST' })), u = encodeURIComponent(upload), czesci = [];
  for (let od = 0, nr = 1; od < plik.size; od += KAWALEK, nr++) {
    const k = plik.slice(od, od + KAWALEK);
    czesci.push(await wytrwale(() => wyslijRaz(`${url}?upload=${u}&nr=${nr}`, k, pr => postep(Math.floor((od + k.size * pr / 100) / plik.size * 100)))));
  }
  await wytrwale(() => api(`${url}?upload=${u}`, { method: 'POST', body: JSON.stringify({ czesci }) }));
}
let wysylanie = false;
async function dodajZdjecia(p, pliki, dzien) {
  if (!pliki.length) return;
  if (wysylanie) return powiedz('Poczekaj, poprzednie pliki jeszcze się dodają.');
  wysylanie = true;
  const zle = []; let ok = 0;
  await oproznij();
  for (const [i, f] of pliki.entries()) {
    const stan = pr => { powiedz(`Dodaję ${i + 1} z ${pliki.length}${pr ? `, ${pr}%` : ''}… Nie zamykaj strony.`); clearTimeout(znikanie); };
    stan();
    const film = ROZSZ_FILM[f.type] || (!f.type.startsWith('image/') && /\.(mp4|mov|m4v|webm)$/i.exec(f.name)?.[1].toLowerCase());
    let dane = f, roz = film || ROZSZ[f.type];
    if (!roz && /hei[cf]/i.test(f.type + f.name)) { try { dane = await naJpg(f); roz = 'jpg'; } catch { /* ta przeglądarka nie zna HEIC */ } }
    if (!roz) { zle.push(`${f.name} (${/hei[cf]$/i.test(f.name) ? 'format HEIC, zapisz jako JPG' : 'nieobsługiwany format'})`); continue; }
    try {
      const id = nowyId(), mini = film ? await klatka(f) : await miniatura(dane), ex = film ? { data: new Date(f.lastModified).toLocaleDateString('sv') } : roz === 'jpg' ? exif(await f.slice(0, 262144).arrayBuffer()) : {};
      const z = { id, plik: `${id}.${roz}`, mini: `${id}-mini.jpg`, podpis: '', data: dzien || (ex.data >= p.od && ex.data <= p.do ? ex.data : ''), lat: ex.lat ?? null, lon: ex.lon ?? null, ...(film && { film: true }) };
      await wyslij(`/api/podroze/${p.id}/zdjecia/${z.plik}`, dane, stan);
      await wyslij(`/api/podroze/${p.id}/zdjecia/${z.mini}`, mini, () => {});
      const cel = podroze.find(x => x.id === p.id);
      if (!cel) break;
      cel.zdjecia.push(z); await zapisz(cel); ok++;
    } catch (e) { zle.push(`${f.name} (${e.name === 'InvalidStateError' ? 'nie da się otworzyć' : e.message})`); }
  }
  wysylanie = false;
  rysuj();
  if (brudne.size) return; // komunikat o nieudanym zapisie zostaje na ekranie
  if (zle.length) powiedz(`${ok ? `Dodane: ${ok}. ` : ''}Nie dodano: ${zle.join(', ')}.`, true);
  else powiedz(`Dodano ${ile(ok, 'plik', 'pliki', 'plików')}.`);
}

function otworzZdjecie(p, id) {
  const dlg = $('#podglad'), l = [...p.zdjecia].sort(poDacie);
  let i = l.findIndex(z => z.id === id);
  if (i < 0) return;
  const pokaz = () => {
    const z = l[i];
    dlg.innerHTML = `<div class="kadr">${z.film ? `<video src="${foto(p, z)}" poster="${foto(p, z, 1)}" controls playsinline preload="metadata"></video><p class="niegra" hidden>Ta przeglądarka nie odtworzy tego filmu. <a href="${foto(p, z)}" download>Pobierz go</a> i otwórz w zwykłym odtwarzaczu.</p>` : `<img src="${foto(p, z)}" alt="${esc(z.podpis || 'Zdjęcie')}">`}
      ${l.length > 1 ? '<button class="str lewo" aria-label="Poprzednie">‹</button><button class="str prawo" aria-label="Następne">›</button>' : ''}<button class="zamknij" aria-label="Zamknij">×</button></div>
      <div class="podpis"><input class="pod" placeholder="Dodaj podpis" aria-label="Podpis" value="${esc(z.podpis)}"><input class="dat" type="date" aria-label="Data zdjęcia" value="${esc(z.data)}"><button class="okl">${okladka(p) === z ? 'To jest okładka' : 'Ustaw jako okładkę'}</button><button class="usun">Usuń</button></div>`;
    if (z.film) $('video', dlg).onerror = () => { $('video', dlg).hidden = true; $('.niegra', dlg).hidden = false; };
    const krok = n => { i = (i + n + l.length) % l.length; pokaz(); };
    if (l.length > 1) { $('.lewo', dlg).onclick = () => krok(-1); $('.prawo', dlg).onclick = () => krok(1); }
    $('.zamknij', dlg).onclick = () => dlg.close();
    $('.pod', dlg).oninput = e => { z.podpis = e.target.value; zapisz(p, 700); };
    $('.dat', dlg).onchange = e => { z.data = e.target.value; zapisz(p); };
    $('.okl', dlg).onclick = e => { p.okladka = z.id; e.target.textContent = 'To jest okładka'; zapisz(p); };
    $('.usun', dlg).onclick = async e => {
      if (!e.target.dataset.pewny) { e.target.dataset.pewny = 1; e.target.textContent = 'Na pewno usunąć?'; return; }
      p.zdjecia = p.zdjecia.filter(x => x !== z); if (p.okladka === z.id) p.okladka = null;
      dlg.close(); await zapisz(p);
      for (const n of [z.plik, z.mini]) await api(`/api/podroze/${p.id}/zdjecia/${n}`, { method: 'DELETE' }).catch(() => {});
    };
    dlg.onkeydown = e => { if (['INPUT', 'VIDEO'].includes(e.target.tagName) || l.length < 2) return; if (e.key === 'ArrowLeft') krok(-1); if (e.key === 'ArrowRight') krok(1); };
  };
  dlg.onclose = () => { dlg.innerHTML = ''; rysuj(); };
  pokaz(); dlg.showModal(); dlg.focus();
}

/* ---------- przykład ---------- */
function przyklad() {
  const p = {
    id: nowyId(), rev: 0, tytul: 'Przykład: maj w Lizbonie', od: '2026-05-09', do: '2026-05-13', gdzie: 'Lizbona', kraj: 'Portugalia', lat: 38.7078, lon: -9.1366,
    osoby: 2, budzet: 5000, kolor: 'czerwony', pomysly: [{ id: nowyId(), nazwa: 'Zdjęcie z żółtym tramwajem 28', link: '', notatka: 'Najlepiej rano, zanim zrobi się tłum.', zrobione: true }], notatki: [{ id: nowyId(), tytul: 'Do spakowania', tresc: 'Wygodne buty\nKurtka od wiatru\nPowerbank' }], okladka: null, zdjecia: [], opis: 'Zmyślony wyjazd, żeby pokazać, jak wygląda wypełniony pamiętnik. Możesz go usunąć w „Edytuj wyjazd”.',
    dni: { '2026-05-09': 'Lot o świcie, w południe już pastel de nata w ręku. Wieczorem spacer po Alfamie, dużo schodów.', '2026-05-11': 'Pociągiem do Sintry. Pałac we mgle, zamek zostawiamy na następny raz.' },
    miejsca: [['Alfama', '2026-05-09', 38.7118, -9.1300, ''], ['Belém', '2026-05-10', 38.6916, -9.2160, 'Do wieży kolejka na godzinę, lepiej przyjść przed 10.'], ['Pałac Pena, Sintra', '2026-05-11', 38.7876, -9.3906, 'Bilety kupić wcześniej przez internet.'], ['Cabo da Roca', '2026-05-12', 38.7804, -9.4989, 'Wieje strasznie.']].map(([nazwa, data, lat, lon, notatka]) => ({ id: nowyId(), nazwa, data, lat, lon, notatka })),
    noclegi: [{ id: nowyId(), nazwa: 'Pensjonat w Baixa (przykład)', adres: 'Baixa, Lizbona', od: '2026-05-09', do: '2026-05-13', kwota: 380, waluta: 'EUR', kurs: 4.3, ocena: 4, link: '', notatka: 'Śniadanie w cenie, pokój od podwórza jest cichszy.', lat: 38.7110, lon: -9.1375 }],
    koszty: [['Bilety lotnicze', 'Transport', '2026-03-02', 1240, 'PLN', 1], ['Kolacja w Alfamie', 'Jedzenie', '2026-05-09', 46, 'EUR', 4.3], ['Wejście do Pałacu Pena', 'Atrakcje', '2026-05-11', 40, 'EUR', 4.3], ['Pociąg do Sintry', 'Transport', '2026-05-11', 10, 'EUR', 4.3]].map(([opis, kategoria, data, kwota, waluta, kurs]) => ({ id: nowyId(), opis, kategoria, data, kwota, waluta, kurs })),
  };
  podroze.push(p); zapisz(p); location.hash = '#/w/' + p.id;
}

/* ---------- zdarzenia ---------- */
let dzienFoto = '';
$('#panel').addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const { p } = trasaUrl(), { a, id, d } = b.dataset, z = k => p[k].find(x => x.id === id);
  ({
    nowy: () => formPodroz(), przyklad, telefon: pokazTelefon, wyloguj, drukuj: () => drukuj(p), 'dzien-mapa': () => pokazDzien(p, d),
    odtworz: () => odtworz(z('pomysly')), 'e-pomysl': () => formPomysl(p, z('pomysly')),
    'n-notatka': () => formNotatka(p), 'e-notatka': () => formNotatka(p, z('notatki')), edytuj: () => formPodroz(p), mapa: () => pokazNaMapie(id), foto: () => otworzZdjecie(p, id),
    'n-miejsce': () => formMiejsce(p, null, d), 'e-miejsce': () => formMiejsce(p, z('miejsca')),
    'n-nocleg': () => formNocleg(p), 'e-nocleg': () => formNocleg(p, z('noclegi')),
    'n-koszt': () => formKoszt(p, null, d), 'e-koszt': () => formKoszt(p, z('koszty')),
    'n-foto': () => { dzienFoto = d || ''; $('#pliki').click(); },
  })[a]();
});
$('#panel').addEventListener('submit', e => { e.preventDefault(); const t = e.target.elements.t.value.trim(); if (t) dodajPomysl(trasaUrl().p, t); });
$('#panel').addEventListener('change', e => {
  const id = e.target.dataset.pomysl;
  if (id) { const { p } = trasaUrl(); p.pomysly.find(x => x.id === id).zrobione = e.target.checked; zapisz(p); rysuj(); }
});
$('#panel').addEventListener('input', e => {
  if (e.target.id === 'szukaj') { szukane = e.target.value; $('#lista').innerHTML = lista(); }
  if (e.target.dataset.dzien) { const { p } = trasaUrl(); p.dni[e.target.dataset.dzien] = e.target.value; dopasuj(e.target); zapisz(p, 700); }
});
for (const [ev, f] of [['mouseover', 'openTooltip'], ['mouseout', 'closeTooltip']])
  $('#panel').addEventListener(ev, e => { const x = e.target.closest('[data-zn]'); if (x && !x.contains(e.relatedTarget)) znaczniki[x.dataset.zn]?.[f](); });
$('#pliki').onchange = e => { const l = [...e.target.files], { p } = trasaUrl(); e.target.value = ''; if (p) dodajZdjecia(p, l, dzienFoto); };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();
  const { p } = trasaUrl(), l = [...e.dataTransfer.files];
  if (!l.length || document.querySelector('dialog[open]')) return;
  p ? dodajZdjecia(p, l) : powiedz('Najpierw otwórz wyjazd, potem przeciągnij zdjęcia.');
});
let ostatni = '';
addEventListener('hashchange', () => {
  const { p } = trasaUrl(), klucz = p?.id || '';
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  if (klucz !== ostatni && !klucz) duzaMapa(false);
  rysuj();
  if (klucz !== ostatni) scrollTo(0, 0);
  ostatni = klucz;
});
if (CHMURA && navigator.serviceWorker) navigator.serviceWorker.register('/sw.js').catch(() => {});
wczytaj().then(() => { ostatni = trasaUrl().p?.id || ''; rysuj(); }).catch(e => e.kod === 401 ? location.reload() : powiedz(e.message, true));
