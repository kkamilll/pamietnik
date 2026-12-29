import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { zbuduj } from '../scripts/build-demo.mjs';
import { bladWyjazdu } from '../wspolne.mjs';

const cel = zbuduj(fs.mkdtempSync(path.join(os.tmpdir(), 'demo-'))), czytaj = f => fs.readFileSync(path.join(cel, f), 'utf8');
test.after(() => fs.rmSync(cel, { recursive: true, force: true }));
const okno = () => { const o = { URL, localStorage: { removeItem() {} } }; o.window = o; vm.runInNewContext(czytaj('dane.js') + ';' + czytaj('demo.js') + ';window.DANE = DEMO_DANE', o); return o; };

test('strona ma wszystkie pliki i same ścieżki względne', () => {
  const h = czytaj('index.html');
  for (const [, u] of h.matchAll(/(?:src|href)="([^"]+)"/g)) if (!u.startsWith('https://')) { assert.ok(!u.startsWith('/'), u); assert.ok(fs.existsSync(path.join(cel, u)), u); }
  assert.ok(!fs.existsSync(path.join(cel, 'sw.js')));
  assert.match(h, /Content-Security-Policy/);
});
test('dane pokazowe są poprawne, a rysunki istnieją', () => {
  const { DANE } = okno();
  assert.ok(DANE.podroze.length >= 3);
  for (const p of DANE.podroze) { assert.equal(bladWyjazdu(JSON.parse(JSON.stringify(p))), null, p.tytul); for (const z of p.zdjecia) assert.ok(DANE.pliki[`${p.id}/${z.mini}`]); }
});
test('zastępczy serwer zapisuje, wykrywa konflikt i usuwa', async () => {
  const { DEMO } = okno(), u = '/api/podroze/nowy123456', b = JSON.stringify({ rev: 0, tytul: 'X' }), n = (await DEMO.api('/api/podroze')).podroze.length;
  assert.equal((await DEMO.api(u, { method: 'PUT', body: b })).rev, 1);
  await assert.rejects(DEMO.api(u, { method: 'PUT', body: b }), e => e.kod === 409);
  assert.equal((await DEMO.api('/api/podroze')).podroze.length, n + 1);
  await DEMO.api(u, { method: 'DELETE' });
  assert.equal((await DEMO.api('/api/podroze')).podroze.length, n);
});
