'use strict';
// Fikcyjne wyjazdy. Daty liczymy od dziś, żeby demo się nie starzało. Obrazki to rysunki, nie zdjęcia prawdziwych miejsc.
const DEMO_DANE = (() => {
  const dzis = Date.now(), d = n => new Date(dzis + n * 864e5).toISOString().slice(0, 10);
  const pliki = {}, podroze = [];
  let nr = 0;
  const id = () => 'demo' + String(++nr).padStart(6, '0');

  function rysunek(typ, [niebo, slonce, dalej, blizej, przod], x) {
    const fala = (y, a, k, f) => { let s = `M0 900V${y}`; for (let i = 0; i <= 1200; i += 40) s += `L${i} ${Math.round(y + a * Math.sin(i / k + f) + a * .4 * Math.sin(i / k * 2.7 + f))}`; return `<path d="${s}L1200 900Z" `; };
    const ksztalt = {
      morze: () => `<path d="M0 520H1200V900H0Z" fill="${dalej}"/>${fala(640, 8, 60, x)}fill="${blizej}"/>${fala(780, 26, 210, x)}fill="${przod}"/><path d="M${700 - x * 60} 500l70-150v150zM${690 - x * 60} 515h110l-22 26h-66z" fill="#fff"/>`,
      gory: () => `<path d="M0 640L220 300 380 500 600 200 820 520 960 360 1200 620V900H0Z" fill="${dalej}"/><path d="M600 200l70 102-44 26-32-30-36 24-28-20zM220 300l52 65-36 14-24-16-30 8z" fill="#fff"/>${fala(640, 50, 170, x)}fill="${blizej}"/>${fala(770, 34, 120, x + 2)}fill="${przod}"/>`,
      miasto: () => { let s = ''; for (let i = 0; i < 13; i++) { const w = 70 + (i * 37 + x * 13) % 50, h = 170 + (i * 83 + x * 59) % 210, l = i * 96 - 20; s += `<path d="M${l} ${760 - h}l${w / 2}-50 ${w / 2} 50v${h}h-${w}z" fill="${i % 2 ? dalej : blizej}"/>`; for (let o = 0; o < 3; o++) s += `<path d="M${l + 16} ${790 - h + o * 50}h14v22h-14zM${l + w - 30} ${790 - h + o * 50}h14v22h-14z" fill="${slonce}"/>`; } return `${s}<path d="M0 760H1200V900H0Z" fill="${przod}"/>`; },
    }[typ]();
    return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" width="1200" height="900"><path d="M0 0H1200V900H0Z" fill="${niebo}"/><circle cx="${250 + x * 170}" cy="${200 + x * 25}" r="85" fill="${slonce}"/>${ksztalt}</svg>`);
  }
  const P = {
    ranek: ['#bfe0ea', '#ffe9a8', '#5b9db5', '#3b7d99', '#e6c78f'], zachod: ['#f6b48a', '#fff0c2', '#a5566b', '#74405f', '#3c2b48'],
    dzien: ['#a9d3f0', '#fff6cf', '#8a9fb3', '#4f8064', '#2f5c46'], noc: ['#22345a', '#f4dc9a', '#3d5586', '#54699a', '#16223d'], lato: ['#cdeaf3', '#ffd977', '#d9825f', '#e9b384', '#8d6a5a'],
  };
  function wyjazd(o) {
    const p = { id: id(), rev: 1, opis: '', osoby: 2, budzet: null, okladka: null, ...o };
    const w = (l, f) => (l || []).map(x => ({ id: id(), ...f(x) }));
    p.dni = Object.fromEntries(Object.entries(o.dni || {}).map(([n, t]) => [d(p.start + +n), t]));
    p.od = d(p.start); p.do = d(p.start + p.ile - 1);
    p.miejsca = w(o.miejsca, ([n, nazwa, lat, lon, notatka = '']) => ({ nazwa, data: d(p.start + n), lat, lon, notatka }));
    p.noclegi = w(o.noclegi, ([a, b, nazwa, adres, lat, lon, kwota, waluta, kurs, ocena, notatka = '']) => ({ nazwa, adres, od: d(p.start + a), do: d(p.start + b), lat, lon, kwota, waluta, kurs, ocena, notatka, link: '' }));
    p.koszty = w(o.koszty, ([n, opis, kategoria, kwota, waluta = 'PLN', kurs = 1]) => ({ opis, kategoria, data: d(p.start + n), kwota, waluta, kurs }));
    p.zdjecia = w(o.zdjecia, ([n, podpis, typ, paleta, x, lat = null, lon = null]) => ({ podpis, data: d(p.start + n), lat, lon, src: rysunek(typ, P[paleta], x) }));
    for (const z of p.zdjecia) { z.plik = `${z.id}.jpg`; z.mini = `${z.id}-mini.jpg`; pliki[`${p.id}/${z.plik}`] = pliki[`${p.id}/${z.mini}`] = z.src; delete z.src; }
    p.pomysly = w(o.pomysly, ([nazwa, notatka, zrobione, link = '']) => ({ nazwa, notatka, zrobione, link }));
    p.notatki = w(o.notatki, ([tytul, tresc]) => ({ tytul, tresc }));
    delete p.start; delete p.ile;
    podroze.push(p);
  }

  wyjazd({
    tytul: 'Pięć dni w Lizbonie', gdzie: 'Lizbona', kraj: 'Portugalia', lat: 38.7078, lon: -9.1366, start: -75, ile: 5, kolor: 'czerwony', budzet: 5000,
    opis: 'Pierwszy raz w Portugalii: tramwaje, schody i ocean.',
    dni: { 0: 'Lot o świcie, w południe już pastel de nata w ręku. Wieczorem spacer po Alfamie, dużo schodów.', 1: 'Belém od rana. Wiatr od rzeki, ale słońce nie odpuszczało.', 2: 'Pociągiem do Sintry. Kolorowy pałac robi wrażenie nawet w tłumie.', 3: 'Najdalej na zachód, jak się da. Staliśmy na klifie i nikt nic nie mówił.' },
    miejsca: [[0, 'Alfama', 38.7118, -9.13], [1, 'Wieża Belém', 38.6916, -9.216, 'Kolejka na godzinę, lepiej przyjść przed 10.'], [2, 'Pałac Pena, Sintra', 38.7876, -9.3906, 'Bilety kupić wcześniej przez internet.'], [3, 'Cabo da Roca', 38.7804, -9.4989, 'Zabrać kurtkę od wiatru.'], [4, 'Park Eduarda VII', 38.7283, -9.1527]],
    noclegi: [[0, 4, 'Pensjonat Pod Azulejos (fikcyjny)', 'Baixa, Lizbona', 38.711, -9.1375, 380, 'EUR', 4.3, 4, 'Śniadanie w cenie, pokój od podwórza jest cichszy.']],
    koszty: [[-60, 'Bilety lotnicze', 'Transport', 1240], [0, 'Kolacja w Alfamie', 'Jedzenie', 46, 'EUR', 4.3], [1, 'Obiad nad rzeką', 'Jedzenie', 38, 'EUR', 4.3], [2, 'Pałac Pena', 'Atrakcje', 40, 'EUR', 4.3], [2, 'Pociąg do Sintry', 'Transport', 10, 'EUR', 4.3], [4, 'Ceramika', 'Zakupy', 35, 'EUR', 4.3]],
    zdjecia: [[0, 'Dachy Alfamy', 'miasto', 'lato', 1, 38.7125, -9.1285], [1, 'Żaglówka na Tagu', 'morze', 'ranek', 2, 38.6925, -9.21], [3, 'Zachód słońca', 'morze', 'zachod', 4, 38.781, -9.497], [4, 'Ostatni wieczór', 'miasto', 'noc', 3]],
    pomysly: [['Zdjęcie z żółtym tramwajem 28', 'Najlepiej rano, zanim zrobi się tłum.', true], ['Koncert fado w małej knajpie', 'Podobno rezerwować dwa dni wcześniej.', false]],
    notatki: [['Na następny raz', 'Wygodne buty to podstawa.\nKarta miejska opłaca się od trzech przejazdów dziennie.']],
  });
  wyjazd({
    tytul: 'Tatry na spokojnie', gdzie: 'Zakopane', kraj: 'Polska', lat: 49.2992, lon: 19.9496, start: -366, ile: 4, kolor: 'zielony', osoby: 3,
    dni: { 0: 'Dojechaliśmy późno, ale na oscypka z żurawiną czas się znalazł.', 1: 'Morskie Oko z samego rana, prawie pusto. Warto było wstać o piątej.', 2: 'Kasprowy w chmurach, a potem nagle wszystko się odsłoniło.' },
    miejsca: [[0, 'Krupówki', 49.2937, 19.954], [1, 'Morskie Oko', 49.1971, 20.0704, 'Parking kupić wcześniej.'], [2, 'Kasprowy Wierch', 49.2319, 19.9817], [3, 'Dolina Kościeliska', 49.2597, 19.868]],
    noclegi: [[0, 3, 'Willa Smrek (fikcyjna)', 'Zakopane', 49.291, 19.962, 960, 'PLN', 1, 5, 'Widok na Giewont z balkonu.']],
    koszty: [[0, 'Paliwo', 'Paliwo i parkingi', 280], [1, 'Parking', 'Paliwo i parkingi', 60], [1, 'Obiad w schronisku', 'Jedzenie', 145], [2, 'Kolejka linowa', 'Atrakcje', 390], [3, 'Kolacja', 'Jedzenie', 210]],
    zdjecia: [[1, 'Poranek nad stawem', 'gory', 'ranek', 1, 49.198, 20.071], [2, 'Ponad chmurami', 'gory', 'dzien', 3, 49.232, 19.982], [3, 'Droga powrotna', 'gory', 'zachod', 4]],
  });
  wyjazd({
    tytul: 'Weekend w Pradze', gdzie: 'Praga', kraj: 'Czechy', lat: 50.0875, lon: 14.4213, start: -240, ile: 3, kolor: 'niebieski',
    dni: { 0: 'Pociąg na czas. Most Karola po zmroku ma zupełnie inny klimat.', 1: 'Hradczany, a potem trzy godziny w antykwariacie.' },
    miejsca: [[0, 'Most Karola', 50.0865, 14.4114], [1, 'Hradczany', 50.09, 14.4005], [2, 'Wyszehrad', 50.0644, 14.4178]],
    noclegi: [[0, 2, 'Hotel U Zegara (fikcyjny)', 'Stare Miasto, Praga', 50.0881, 14.4229, 4200, 'CZK', 0.175, 3]],
    koszty: [[0, 'Pociąg', 'Transport', 420], [1, 'Knedliki i kofola', 'Jedzenie', 680, 'CZK', 0.175], [1, 'Książki', 'Zakupy', 900, 'CZK', 0.175]],
    zdjecia: [[0, 'Most po zmroku', 'miasto', 'noc', 2, 50.0866, 14.412], [1, 'Czerwone dachy', 'miasto', 'zachod', 4]],
  });
  wyjazd({
    tytul: 'Norweskie fiordy', gdzie: 'Bergen', kraj: 'Norwegia', lat: 60.3943, lon: 5.3259, start: 45, ile: 7, kolor: 'zolty', budzet: 9000,
    opis: 'Plan na najbliższy wyjazd.',
    miejsca: [[0, 'Bryggen', 60.3975, 5.3245], [2, 'Flåm', 60.8638, 7.1138, 'Kolej widokowa.'], [4, 'Geiranger', 62.1008, 7.2059]],
    koszty: [[-20, 'Bilety lotnicze', 'Transport', 1180]],
    pomysly: [['Rejs po fiordzie', 'Sprawdzić godziny przed wyjazdem.', false], ['Zupa rybna na targu w Bergen', '', false]],
    notatki: [['Do spakowania', 'Kurtka przeciwdeszczowa\nTermos\nPowerbank']],
  });
  return { podroze, pliki };
})();
