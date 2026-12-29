// Przenoszenie danych: wyslij() z folderu dane/ do internetu, pobierz() z internetu do folderu kopia-z-internetu/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ID, PLIK } from '../wspolne.mjs';

const TU = path.dirname(fileURLToPath(import.meta.url)), GLOWNY = path.dirname(TU);
const KAWALEK = 10 * 1024 * 1024;

export async function polacz(adres, haslo) {
  const r = await fetch(adres + '/login', { method: 'POST', body: new URLSearchParams({ haslo }), redirect: 'manual' });
  if (r.status !== 303) throw new Error('Nie udało się zalogować do ' + adres);
  const Cookie = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  return async (url, o = {}, dozwolone = []) => {
    for (let i = 0; ; i++) {
      let w, e;
      try { w = await fetch(adres + url, { ...o, headers: { Cookie } }); } catch (x) { e = x; }
      if (w && (w.ok || dozwolone.includes(w.status))) return w;
      if (i >= 4 || (w && w.status < 500) || w?.status === 507) throw new Error(`${url}: ${w ? (await w.json().catch(() => ({}))).blad || w.status : e.message}`);
      await new Promise(r => setTimeout(r, 1000 * 2 ** i));
    }
  };
}
const wyjazdy = dane => fs.existsSync(dane) ? fs.readdirSync(dane).filter(d => ID.test(d) && fs.existsSync(path.join(dane, d, 'podroz.json'))) : [];
const uzywane = p => [...p.zdjecia.flatMap(z => [z.plik, z.mini]), ...(p.pomysly || []).map(x => x.mini)].filter(n => PLIK.test(n || ''));

export async function wyslij(api, dane = path.join(GLOWNY, 'dane')) {
  const sa = new Map((await (await api('/api/podroze')).json()).podroze.map(p => [p.id, p]));
  let n = 0;
  for (const id of wyjazdy(dane)) {
    const p = JSON.parse(fs.readFileSync(path.join(dane, id, 'podroz.json'), 'utf8'));
    const s = sa.get(id); // przerwane przenoszenie kończymy od miejsca, w którym stanęło
    if (s && !s.przenoszenie) { console.log(`  Już jest w internecie: ${p.tytul}`); continue; }
    // Najpierw wersja bez zdjęć, na końcu pełna, żeby nigdy nie było odnośników do niewysłanych plików.
    let rev = s?.rev;
    if (!s) {
      const pusty = { ...p, rev: 0, tytul: p.tytul + ' (przenoszenie…)', przenoszenie: true, zdjecia: [], pomysly: [] };
      if ((await api('/api/podroze/' + id, { method: 'PUT', body: JSON.stringify(pusty) }, [409])).status === 409) { console.log(`  Pomijam, bo usunięto go w internecie: ${p.tytul}`); continue; }
      rev = 1;
    }
    try {
      for (const plik of uzywane(p)) {
        const f = path.join(dane, id, 'zdjecia', plik), url = `/api/podroze/${id}/zdjecia/${plik}`;
        if (!fs.existsSync(f)) { console.log('  Brakuje pliku na dysku: ' + plik); continue; }
        const b = await fs.openAsBlob(f);
        if (b.size <= KAWALEK * 2) await api(url, { method: 'PUT', body: b });
        else {
          const { upload } = await (await api(`${url}?start=${b.size}`, { method: 'POST' })).json(), u = encodeURIComponent(upload), czesci = [];
          for (let od = 0, nr = 1; od < b.size; od += KAWALEK, nr++) czesci.push(await (await api(`${url}?upload=${u}&nr=${nr}`, { method: 'PUT', body: b.slice(od, od + KAWALEK) })).json());
          await api(`${url}?upload=${u}`, { method: 'POST', body: JSON.stringify({ czesci }) });
        }
      }
      await api('/api/podroze/' + id, { method: 'PUT', body: JSON.stringify({ ...p, rev }) });
    } catch (e) { throw new Error(`Nie przeniesiono do końca „${p.tytul}”. Na dysku nic nie zginęło. Uruchom ten plik jeszcze raz, a przenoszenie się dokończy. (${e.message})`); }
    console.log(`  Przeniesiono: ${p.tytul}`); n++;
  }
  return n;
}
export async function pobierz(api, cel = path.join(GLOWNY, 'kopia-z-internetu')) {
  const { podroze } = await (await api('/api/podroze')).json();
  let nowe = 0;
  for (const p of podroze) {
    if (!ID.test(p.id)) continue;
    const zd = path.join(cel, p.id, 'zdjecia');
    fs.mkdirSync(zd, { recursive: true });
    for (const plik of uzywane(p)) {
      const f = path.join(zd, plik);
      if (fs.existsSync(f)) continue;
      const r = await api(`/zdjecia/${p.id}/${plik}`, {}, [404]);
      if (r.status === 404) { console.log('  Brakuje w internecie: ' + plik); continue; }
      const { Readable } = await import('node:stream'), { pipeline } = await import('node:stream/promises');
      await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(f + '.tmp'));
      fs.renameSync(f + '.tmp', f); nowe++;
    }
    fs.writeFileSync(path.join(cel, p.id, 'podroz.json'), JSON.stringify(p, null, 2));
  }
  console.log(`  Kopia gotowa: ${podroze.length} wyjazdów, ${nowe} nowych plików.\n  Folder: ${cel}`);
}

if (process.argv[2] === 'pobierz') {
  try {
    const czyt = n => fs.readFileSync(path.join(TU, n), 'utf8').trim();
    await pobierz(await polacz(process.env.ADRES || czyt('adres.txt'), process.env.HASLO || czyt('haslo.txt')), process.env.CEL);
  } catch (e) { console.error('  Nie udało się: ' + e.message); process.exitCode = 1; }
}
