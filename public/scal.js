'use strict';
const LISTY = ['miejsca', 'noclegi', 'koszty', 'zdjecia', 'pomysly', 'notatki'];
const takie = (a, b) => JSON.stringify(a) === JSON.stringify(b);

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

if (typeof module !== 'undefined') module.exports = { scal, LISTY }; // dla testów
