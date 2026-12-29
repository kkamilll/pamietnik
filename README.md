# Pamiętnik podróży

[![Testy](https://github.com/kkamilll/pamietnik/actions/workflows/ci.yml/badge.svg)](https://github.com/kkamilll/pamietnik/actions/workflows/ci.yml)

Aplikacja do zapisywania wyjazdów: trasa na mapie, dziennik dzień po dniu, noclegi, koszty, zdjęcia i filmy.

**[Demo na żywo](https://kkamilll.github.io/pamietnik/)** - działa w przeglądarce, na fikcyjnych danych, bez logowania. Zmiany znikają po odświeżeniu.

![Widok wyjazdu z dziennikiem i mapą](docs/screenshot.png)

## Funkcje

- **Dziennik:** zapiski, miejsca, zdjęcia, wydatki i pogoda dla każdego dnia, wspomnienia sprzed lat
- **Mapa:** trasa wyjazdu i jej odtwarzanie, widok satelitarny i terenowy
- **Wyszukiwarka miejsc:** hotele, jedzenie, atrakcje i punkty widokowe z okolicy, dodawane do wyjazdu z mapy
- **Noclegi i koszty:** kategorie, budżet, koszt na osobę, przeliczanie walut po kursie NBP
- **Galeria:** zdjęcia i filmy, przypisywane do dnia i miejsca na podstawie danych z pliku
- **Pomysły i notatki:** linki z TikToka, Instagrama i YouTube, odhaczanie zaliczonych
- **Kilka urządzeń naraz:** zmiany z komputera i telefonu łączą się same
- **Wygoda:** widok mobilny, wydruk i PDF, w wersji internetowej instalacja na telefonie (PWA) i pisanie bez zasięgu

## Uruchomienie

Wymaga Node.js 22.19 lub nowszego. Niczego więcej nie trzeba instalować.

```bash
npm start    # http://localhost:4870
```

W Windows wystarczy dwuklik na `start.bat`.

| Komenda | Opis |
| --- | --- |
| `npm run dev` | Uruchomienie z restartem po zmianach |
| `npm test` | Testy serwera, wersji internetowej, łączenia zmian i demo |
| `npm run build:demo` | Buduje demo do katalogu `dist/` |

| Plik | Opis |
| --- | --- |
| `start.bat` | Uruchamia aplikację, a po wdrożeniu otwiera wersję internetową |
| `wdroz-w-internecie.bat` | Wdraża lub aktualizuje wersję internetową na Cloudflare |
| `kopia-zapasowa.bat` | Pobiera dane z wersji internetowej do `kopia-z-internetu/` |

Telefon w tym samym Wi-Fi: na stronie głównej kliknij **Telefon** i zeskanuj kod QR.

## Konfiguracja

Na komputerze niepotrzebna.

| Zmienna | Domyślnie | Opis |
| --- | --- | --- |
| `PORT` | `4870` | Port HTTP |
| `DANE` | `./dane` | Katalog danych |
| `BEZ_PRZEGLADARKI` | brak | Dowolna wartość wyłącza otwieranie przeglądarki |
| `LIMIT_GB` | `9.5` | Limit miejsca na pliki w wersji internetowej, ustawiany w [`chmura/wrangler.jsonc`](chmura/wrangler.jsonc) |

## Baza danych

| | Wyjazdy | Zdjęcia i filmy | Kopie |
| --- | --- | --- | --- |
| **Na komputerze** | pliki JSON, bez bazy: `dane/<id>/podroz.json` | `dane/<id>/zdjecia/` | codzienna kopia zmienianego wyjazdu w `dane/<id>/kopie/` |
| **W internecie** | Cloudflare D1 (SQLite) | Cloudflare R2 | codzienna kopia zmienianego wyjazdu w bazie, trzymana 60 dni |

Tabele w D1 powstają same przy pierwszym uruchomieniu:

| Tabela | Zawartość |
| --- | --- |
| `podroze` | Wyjazdy: jeden wiersz na wyjazd, treść w JSON i numer wersji do wykrywania równoczesnych zmian |
| `kopie` | Stan wyjazdu sprzed pierwszej zmiany danego dnia |
| `pliki` | Rozmiary plików z R2 (do limitu miejsca) i data usunięcia |

Usunięte rzeczy na komputerze trafiają do `dane/_kosz/`, a w internecie znikają na stałe po 30 dniach. Folder `dane` kopiuj także poza komputer.

## Hosting

| | Gdzie | Baza | Co trzeba zrobić |
| --- | --- | --- | --- |
| **Teraz** | GitHub Pages (demo) | brak, fikcyjne dane w pamięci przeglądarki | nic, publikuje się po każdym `git push` |
| **Teraz** | Na komputerze | pliki JSON | `npm start` |
| **Może być** | Cloudflare Workers | D1 (SQLite) i R2 | konto Cloudflare z włączonym R2, potem `wdroz-w-internecie.bat` |
| **Później** | Własny serwer (VPS) | SQLite | dodać do `server.js` logowanie hasłem i obsługę domeny |

Wdrożenie na Cloudflare:

1. Załóż konto na [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) i włącz w panelu **R2 Object Storage**.
2. Uruchom `wdroz-w-internecie.bat` i zaloguj się w przeglądarce.

Skrypt utworzy bazę i miejsce na pliki, wygeneruje hasło, przeniesie wyjazdy z folderu `dane` i wyświetli adres. Żeby zmienić hasło i wylogować wszystkie urządzenia, usuń `chmura/haslo.txt` i uruchom go ponownie.

## Bezpieczeństwo

- **Na komputerze:** bez hasła wchodzi tylko ten komputer, telefon potrzebuje klucza z kodu QR, który można unieważnić. Połączenie w Wi-Fi nie jest szyfrowane, więc używaj go w zaufanej sieci.
- **W internecie:** jedno wspólne, losowe hasło, podpisane ciasteczko sesji, wymuszony HTTPS.
- **Dane:** walidacja na serwerze, zapytania parametryzowane, ścisłe CSP, ochrona CSRF i przed DNS rebinding.
- **Prywatność:** hasło i folder `dane` są poza gitem. Usługi map, pogody i kursów dostają tylko szukane hasła, miejsca i daty, bez zapisków i zdjęć.

## Budowa

Node.js bez zewnętrznych bibliotek po stronie serwera, interfejs w czystym JavaScript, Leaflet i MapLibre GL.

```
server.js        serwer na komputer
wspolne.mjs      walidacja i nagłówki wspólne dla obu wersji
public/          interfejs
chmura/          wersja internetowa: serwer, wdrożenie, przenoszenie danych
demo/            wersja działająca w przeglądarce (GitHub Pages)
scripts/         budowa demo
tests/           testy
dane/            wyjazdy i zdjęcia (poza gitem)
```

Dane: [OpenStreetMap](https://www.openstreetmap.org/copyright), [OpenFreeMap](https://openfreemap.org), [OpenTopoMap](https://opentopomap.org), Esri, [Open-Meteo](https://open-meteo.com), [NBP](https://api.nbp.pl).

## Autor

[Kamil](https://github.com/kkamilll)
