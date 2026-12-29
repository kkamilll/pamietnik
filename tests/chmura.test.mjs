// Wersja internetowa na atrapach Cloudflare: D1 udaje wbudowane SQLite, R2 zwykła mapa.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

const HASLO = 'haslo-testowe-123', A = 'https://pamietnik.example', ID = 'abcdef123456', W = { rev: 0, tytul: 'Test', od: '2026-01-01', do: '2026-01-03' };
let worker, env, C, nr = 0;
function atrapy() {
  const db = new DatabaseSync(':memory:'), r2 = new Map();
  const zap = (sql, a = []) => ({
    bind: (...x) => zap(sql, x), first: async () => db.prepare(sql).get(...a) ?? null, all: async () => ({ results: db.prepare(sql).all(...a) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...a).changes) } }),
  });
  return {
    db, r2, HASLO, LIMIT_GB: '0.000001', // 1000 bajtów
    BAZA: { prepare: s => zap(s), batch: async l => { const w = []; for (const z of l) w.push(await z.run()); return w; } },
    PLIKI: {
      put: async (k, b, o) => { const d = new Uint8Array(await new Response(b).arrayBuffer()); r2.set(k, { d, ...o }); return { size: d.length }; },
      get: async (k, { range } = {}) => { const o = r2.get(k); if (!o) return null; const n = o.d.length, a = range?.offset ?? (range ? Math.max(0, n - range.suffix) : 0); if (a >= n) throw new Error('zakres'); return { size: n, httpMetadata: o.httpMetadata, body: o.d.slice(a, range?.length ? a + range.length : n) }; },
      delete: async l => l.forEach(k => r2.delete(k)),
    },
    STRONA: { fetch: async () => new Response('strona') },
  };
}
const f = (u, o = {}) => worker.fetch(new Request(A + u, { redirect: 'manual', ...o, headers: { Cookie: C, ...o.headers } }), env);
const put = (b, id = ID) => f('/api/podroze/' + id, { method: 'PUT', body: JSON.stringify(b) });
const plik = (n, t) => f(`/api/podroze/${ID}/zdjecia/${n}`, { method: 'PUT', body: t, headers: { 'Content-Length': String(t.length) } });
const lista = async () => (await (await f('/api/podroze')).json()).podroze;
beforeEach(async () => {
  worker = (await import(`../chmura/worker.js?${++nr}`)).default; env = atrapy(); C = '';
  const r = await f('/login', { method: 'POST', body: new URLSearchParams({ haslo: HASLO }) });
  assert.equal(r.status, 303);
  C = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  assert.match(r.headers.getSetCookie()[0], /HttpOnly; SameSite=Lax.*Secure/);
});

test('bez logowania nic nie widać', async () => {
  C = '';
  for (const u of ['/', '/app.js', '/api/podroze', `/zdjecia/${ID}/a.jpg`]) assert.equal((await f(u)).status, 401, u);
  assert.equal((await f('/login', { method: 'POST', body: new URLSearchParams({ haslo: 'zle' }) })).status, 401);
  C = 'sesja=9999999999.' + 'a'.repeat(64);
  assert.equal((await f('/api/podroze')).status, 401);
});
test('HTTPS jest wymuszony, bez hasła serwer się nie otwiera', async () => {
  const r = await worker.fetch(new Request('http://pamietnik.example/login'), env);
  assert.deepEqual([r.status, r.headers.get('location')], [301, 'https://pamietnik.example/login']);
  assert.ok((await f('/')).headers.has('strict-transport-security'));
  env.HASLO = '';
  assert.equal((await f('/')).status, 500);
});
test('zapis, konflikt wersji, kopia, usunięcie', async () => {
  assert.deepEqual(await (await put(W)).json(), { rev: 1 });
  assert.equal((await put(W)).status, 409);
  assert.deepEqual(await (await put({ ...W, rev: 1, tytul: 'Nowy' })).json(), { rev: 2 });
  const [p] = await lista();
  assert.deepEqual([p.tytul, p.rev], ['Nowy', 2]);
  assert.equal(env.db.prepare('SELECT COUNT(*) AS n FROM kopie').get().n, 1);
  await f('/api/podroze/' + ID, { method: 'DELETE' });
  assert.deepEqual(await lista(), []);
});
test('obce źródło i złe dane są odrzucane', async () => {
  assert.equal((await f('/api/podroze/' + ID, { method: 'PUT', body: '{}', headers: { Origin: 'https://zly.pl' } })).status, 403);
  assert.equal((await put({ ...W, od: '<b>' })).status, 400);
});
test('pliki: fragmenty i limit miejsca', async () => {
  await put(W);
  assert.equal((await plik('a.mp4', '0123456789')).status, 200);
  const r = await f(`/zdjecia/${ID}/a.mp4`, { headers: { Range: 'bytes=2-4' } });
  assert.deepEqual([r.status, r.headers.get('content-range'), await r.text()], [206, 'bytes 2-4/10', '234']);
  assert.equal((await f(`/zdjecia/${ID}/a.mp4`, { headers: { Range: 'bytes=99-' } })).status, 416);
  assert.equal((await plik('b.jpg', 'x'.repeat(995))).status, 507);
  assert.equal((await f(`/api/podroze/${ID}/zdjecia/c.mp4?start=5000`, { method: 'POST' })).status, 507);
});
test('po 30 dniach usunięte pliki zwalniają miejsce', async () => {
  await put(W); await plik('a.jpg', 'xx'); await plik('b.jpg', 'yy'); await plik('c.jpg', 'zz');
  await f(`/api/podroze/${ID}/zdjecia/a.jpg`, { method: 'DELETE' }); await f(`/api/podroze/${ID}/zdjecia/b.jpg`, { method: 'DELETE' });
  env.db.exec(`UPDATE pliki SET kosz = datetime('now', '-31 days') WHERE klucz LIKE '%/a.jpg'`);
  await worker.scheduled({}, env);
  assert.deepEqual([...env.r2.keys()], [`${ID}/b.jpg`, `${ID}/c.jpg`]);
});
