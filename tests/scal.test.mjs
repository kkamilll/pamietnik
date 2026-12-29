import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { scal, LISTY } = createRequire(import.meta.url)('../public/scal.js');

const w = (o = {}) => structuredClone({ dni: {}, rev: 1, ...Object.fromEntries(LISTY.map(k => [k, []])), ...o });
const dzien = (b, l, s) => scal(w({ dni: { d: b } }), w({ dni: { d: l } }), w({ dni: { d: s } })).dni.d;

test('zapiski z dwóch urządzeń nie giną', () => {
  assert.equal(dzien('', 'z telefonu', 'z komputera'), 'z komputera\nz telefonu');
  assert.equal(dzien('a', 'ab', 'ac'), 'ac\nb');
});
test('zmiana tylko po jednej stronie wygrywa, także skrócenie i usunięcie wpisu', () => {
  assert.equal(dzien('abc def', 'abc', 'abc def'), 'abc');
  assert.equal(dzien('x', '', 'x'), '');
  assert.equal(dzien('a', 'a', 'ab'), 'ab');
});
test('pola: lokalna zmiana zostaje, nietknięte pole bierze wartość z serwera', () => {
  const r = scal(w({ tytul: 'A', gdzie: 'X' }), w({ tytul: 'B', gdzie: 'X' }), w({ tytul: 'A', gdzie: 'Y', rev: 5 }));
  assert.deepEqual([r.tytul, r.gdzie, r.rev], ['B', 'Y', 5]);
});
test('listy: dodania z obu stron zostają, usunięcia działają', () => {
  const k = id => ({ id, opis: id }), r = scal(w({ koszty: [k('a'), k('b'), k('c')] }), w({ koszty: [k('b'), k('c'), k('l')] }), w({ koszty: [k('a'), k('b'), k('s')] }));
  assert.deepEqual(r.koszty.map(x => x.id), ['b', 's', 'l']);
});
