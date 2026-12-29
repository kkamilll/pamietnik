import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ID = 'abcdef123456', W = { rev: 0, tytul: 'Test', od: '2026-01-01', do: '2026-01-03', zdjecia: [] };
let proces, dane, port, U;
before(async () => {
  port = await new Promise(r => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  dane = fs.mkdtempSync(path.join(os.tmpdir(), 'pamietnik-')); U = `http://localhost:${port}`;
  proces = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url))], { env: { ...process.env, PORT: port, DANE: dane, BEZ_PRZEGLADARKI: '1' }, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((ok, zle) => { proces.stdout.once('data', ok); proces.once('exit', () => zle(new Error('serwer nie wystartował'))); });
});
after(async () => { const k = new Promise(r => proces.once('exit', r)); proces.kill(); await k; fs.rmSync(dane, { recursive: true, force: true }); });

const put = (b, id = ID, h) => fetch(`${U}/api/podroze/${id}`, { method: 'PUT', body: JSON.stringify(b), headers: h });
const surowe = (sciezka, host = `localhost:${port}`) => new Promise((ok, zle) => http.get({ port, host: '127.0.0.1', path: sciezka, headers: { host }, agent: false }, r => { let t = ''; r.on('data', d => { t += d; }); r.on('end', () => ok({ status: r.statusCode, t })); }).on('error', zle));

test('zapis, odczyt, konflikt wersji i kopia', async () => {
  assert.deepEqual(await (await put(W)).json(), { rev: 1 });
  assert.equal((await put(W)).status, 409);
  assert.equal((await put({ ...W, rev: 1, tytul: 'Nowy' })).status, 200);
  const { podroze } = await (await fetch(U + '/api/podroze')).json();
  assert.equal(podroze[0].tytul, 'Nowy');
  assert.equal(fs.readdirSync(path.join(dane, ID, 'kopie')).length, 1);
});
test('odrzuca niepoprawne dane', async () => { for (const b of [null, [], { od: 1 }]) assert.equal((await put(b, 'zlywyjazd1')).status, 400); });
test('pliki: zapis, fragmenty, kosz', async () => {
  const u = `${U}/api/podroze/${ID}/zdjecia/a1.mp4`;
  assert.equal((await fetch(u, { method: 'PUT', body: '0123456789' })).status, 200);
  const r = await fetch(`${U}/zdjecia/${ID}/a1.mp4`, { headers: { Range: 'bytes=2-4' } });
  assert.deepEqual([r.status, r.headers.get('content-range'), await r.text()], [206, 'bytes 2-4/10', '234']);
  assert.equal((await fetch(`${U}/zdjecia/${ID}/a1.mp4`, { headers: { Range: 'bytes=99-' } })).status, 416);
  assert.equal((await fetch(`${U}/api/podroze/${ID}/zdjecia/a.html`, { method: 'PUT', body: 'x' })).status, 404);
  assert.equal((await fetch(u, { method: 'DELETE' })).status, 200);
  assert.equal(fs.readdirSync(path.join(dane, '_kosz')).length, 1);
});
test('obce strony i adresy nie mają dostępu', async () => {
  assert.equal((await put(W, 'obcy123456', { Origin: 'https://zly.pl' })).status, 403);
  assert.equal((await surowe('/api/podroze', 'zly.pl')).status, 403);
});
test('nie wychodzi poza public/ i nie zdradza ścieżek', async () => {
  for (const s of ['/..%2fserver.js', '/..%5cserver.js', '/%2e%2e/%2e%2e/server.js', '/%E0%A4%A', '/a%00b']) {
    const r = await surowe(s);
    assert.ok(r.status >= 400, s); assert.ok(!r.t.includes(dane) && !r.t.includes('node:'), s);
  }
});
test('klucz telefonu można unieważnić', async t => {
  const k = async method => (await (await fetch(U + '/api/telefon', { method })).json()).adresy[0];
  const stary = await k('GET');
  if (!stary) return t.skip('brak sieci');
  assert.equal((await fetch(new URL(stary).origin + '/api/podroze')).status, 401);
  assert.equal((await fetch(stary, { redirect: 'manual' })).status, 302);
  const nowy = await k('POST');
  assert.notEqual(stary, nowy);
  assert.equal((await fetch(stary, { redirect: 'manual' })).status, 401);
});
