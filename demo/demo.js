'use strict';
// Zastępuje serwer w wersji pokazowej: wyjazdy i pliki leżą w pamięci karty i znikają po odświeżeniu.
(() => {
  const kopia = x => JSON.parse(JSON.stringify(x));
  const podroze = new Map(DEMO_DANE.podroze.map(p => [p.id, p])), pliki = new Map(Object.entries(DEMO_DANE.pliki));
  const blad = (kod, tekst) => { throw Object.assign(new Error(tekst), { kod }); };
  try { localStorage.removeItem('zalegle'); } catch { /* pamięć wyłączona */ }

  async function api(url, { method = 'GET', body } = {}) {
    const [, , id, co, plik] = url.split('?')[0].split('/').filter(Boolean);
    if (!id) return { podroze: kopia([...podroze.values()]), bledy: [] };
    const p = podroze.get(id), klucz = `${id}/${plik}`;
    if (!co && method === 'PUT') {
      const d = JSON.parse(body);
      if ((d.rev || 0) !== (p?.rev || 0)) blad(409, 'Wyjazd zmieniono w innej karcie');
      podroze.set(id, { ...d, id, rev: (d.rev || 0) + 1 });
      return { rev: podroze.get(id).rev };
    }
    if (!co && method === 'DELETE') { podroze.delete(id); return {}; }
    if (!p) blad(404, 'Nie ma takiego wyjazdu');
    if (co === 'link') {
      const yt = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/))([\w-]{6,20})/.exec(JSON.parse(body).link)?.[1];
      return yt ? { film: { typ: 'youtube', id: yt } } : {};
    }
    if (co === 'zdjecia' && method === 'PUT') { pliki.set(klucz, URL.createObjectURL(body)); return {}; }
    if (co === 'zdjecia' && method === 'DELETE') { const u = pliki.get(klucz); pliki.delete(klucz); if (u?.startsWith('blob:')) URL.revokeObjectURL(u); return {}; }
    return blad(404, 'Nie ma takiej operacji');
  }
  window.DEMO = { api, plik: (id, plik) => pliki.get(`${id}/${plik}`) || '' };
})();
