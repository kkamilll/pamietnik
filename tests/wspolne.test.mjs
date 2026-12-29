import test from 'node:test';
import assert from 'node:assert/strict';
import { bladWyjazdu, opisLinku, PLIK } from '../wspolne.mjs';

const p = { od: '2026-01-01', do: '2026-01-02' };
test('poprawny wyjazd przechodzi', () => assert.equal(bladWyjazdu({ ...p, osoby: 2, dni: { '2026-01-01': 'x' }, zdjecia: [{ id: 'a', plik: 'a.jpg', mini: 'a-mini.jpg' }] }), null));
for (const [n, x] of Object.entries({
  'null': null, 'lista': [], 'zła data': { ...p, od: '"><img>' }, 'tekst zamiast liczby': { ...p, osoby: '<b>' }, 'zły identyfikator': { ...p, koszty: [{ id: 'a"b' }] },
  'ścieżka w nazwie pliku': { ...p, zdjecia: [{ id: 'a', plik: '../../x.jpg' }] }, 'ocena ujemna': { ...p, noclegi: [{ id: 'a', ocena: -1 }] }, 'zły klucz dnia': { ...p, dni: { x: 'y' } },
})) test('odrzuca: ' + n, () => assert.ok(bladWyjazdu(x)));
test('nazwy plików', () => { assert.ok(PLIK.test('ab12-mini.jpg')); for (const n of ['../a.jpg', 'a.html', 'a.jpg.exe', 'A.jpg', '']) assert.ok(!PLIK.test(n), n); });
test('linki: nie pobiera nic spoza YouTube i TikToka', async t => {
  const f = t.mock.method(globalThis, 'fetch', () => { throw new Error('nie wolno'); });
  for (const u of ['http://127.0.0.1:4870/api', 'https://youtube.com.zly.pl/watch?v=abcdefghijk', 'file:///etc/passwd', 'bzdura', undefined]) assert.deepEqual(await opisLinku(u), {});
  assert.equal(f.mock.callCount(), 0);
});
