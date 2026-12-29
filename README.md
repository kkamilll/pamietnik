# Pamiętnik podróży

Aplikacja do zapisywania wyjazdów: trasa na mapie, dziennik dzień po dniu, noclegi, koszty, zdjęcia i filmy. Działa na komputerze z Windows, a po wdrożeniu także w internecie, na telefonie i bez zasięgu.

![Widok wyjazdu: dziennik po lewej, mapa z trasą po prawej](docs/zrzut.png)

## Funkcje

- **Dziennik:** zapiski, miejsca, zdjęcia, wydatki i pogoda dla każdego dnia
- **Mapa:** trasa wyjazdu, odtwarzanie jej krok po kroku, widok satelitarny i terenowy
- **Wyszukiwarka miejsc:** hotele, jedzenie, atrakcje i punkty widokowe z okolicy, dodawane jednym kliknięciem
- **Noclegi i koszty:** podział na kategorie, budżet, koszt na osobę, przeliczanie walut po kursie NBP
- **Galeria:** zdjęcia i filmy, automatycznie przypisywane do dnia i miejsca, jeśli plik ma te dane
- **Pomysły i notatki:** linki z TikToka, Instagrama i YouTube, lista rzeczy do odhaczenia
- **Wydruk:** cały wyjazd jako PDF

## Wymagania

- Windows 10 lub 11
- [Node.js](https://nodejs.org) 22.19 lub nowszy
- przeglądarka Chrome, Edge, Firefox albo Safari

Aplikacja nie wymaga instalowania żadnych pakietów.

## Uruchomienie

Kliknij dwa razy `start.bat`. Pamiętnik otworzy się pod adresem http://localhost:4870. Zamknięcie czarnego okna wyłącza aplikację.

### Telefon w domowym Wi-Fi

1. Połącz telefon z tą samą siecią co komputer.
2. Na stronie głównej kliknij **Telefon** i zeskanuj kod QR.

Komputer musi być włączony. Przycisk **Odłącz wszystkie telefony** unieważnia dotychczasowy kod.

## Wersja internetowa

Działa bez włączonego komputera. Korzysta z Cloudflare Workers (aplikacja), D1 (wyjazdy) i R2 (zdjęcia i filmy).

1. Załóż konto na [dash.cloudflare.com](https://dash.cloudflare.com/sign-up).
2. W panelu wybierz **R2 Object Storage** i dokończ aktywację.
3. Uruchom `wdroz-w-internecie.bat` i zaloguj się w przeglądarce, która się otworzy.

Skrypt utworzy bazę i miejsce na pliki, wygeneruje hasło, przeniesie wyjazdy z folderu `dane` i wyświetli adres strony. Od tej pory `start.bat` otwiera wersję internetową.

**Aktualizacja:** po zmianach w kodzie uruchom ten sam plik ponownie. Istniejące wyjazdy zostają bez zmian.

**Zmiana hasła:** usuń `chmura/haslo.txt` i uruchom `wdroz-w-internecie.bat`. Powstanie nowe hasło, a wszystkie urządzenia zostaną wylogowane.

**Limit miejsca:** aplikacja przestaje przyjmować pliki po przekroczeniu 9,5 GB, żeby zmieścić się w darmowych 10 GB. Wartość zmienisz w `chmura/wrangler.jsonc` (`LIMIT_GB`).

### Bez zasięgu

Po pierwszym otwarciu strony można bez internetu czytać dziennik i pisać. Zmiany wysyłają się po odzyskaniu połączenia i łączą ze zmianami z innych urządzeń. Mapa, wyszukiwarka i dodawanie zdjęć wymagają internetu.

## Kopia zapasowa

| Wersja | Jak zrobić kopię |
| --- | --- |
| Na komputerze | Skopiuj folder `dane` na inny dysk |
| Internetowa | Uruchom `kopia-zapasowa.bat`, pliki trafią do `kopia-z-internetu` |

Na komputerze usunięte rzeczy trafiają do `dane/_kosz` i zostają tam, dopóki ich nie skasujesz. W wersji internetowej są usuwane na stałe po 30 dniach.

## Konfiguracja

Wersję na komputerze można dostosować zmiennymi środowiskowymi:

| Zmienna | Domyślnie | Opis |
| --- | --- | --- |
| `PORT` | `4870` | port serwera |
| `DANE` | `dane` | folder z wyjazdami |
| `BEZ_PRZEGLADARKI` | brak | dowolna wartość wyłącza otwieranie przeglądarki |

## Struktura projektu

```
server.js               serwer na komputer
wspolne.mjs             kod wspólny obu wersji: walidacja, nagłówki, opisy linków
public/                 interfejs (HTML, CSS, JavaScript, service worker)
public/vendor/          biblioteki i font
chmura/worker.js        serwer wersji internetowej
chmura/wdroz.mjs        wdrożenie na Cloudflare
chmura/dane.mjs         przenoszenie danych i kopia zapasowa
dane/<id>/podroz.json   dane wyjazdu, obok folder zdjecia/
```

## Bezpieczeństwo i prywatność

- Wersja na komputerze wpuszcza bez hasła tylko ten komputer. Inne urządzenia potrzebują klucza z kodu QR.
- Połączenie telefonu z komputerem w Wi-Fi nie jest szyfrowane. Używaj go w zaufanej sieci.
- Wersja internetowa działa tylko przez HTTPS i wymaga hasła. Każdy, kto je zna, może edytować i usuwać wyjazdy.
- Hasło jest zapisane w `chmura/haslo.txt`. Nie udostępniaj tego pliku ani folderu `dane`. Oba są pominięte w `.gitignore`.
- Zewnętrzne usługi dostają tylko to, co potrzebne do działania: oglądany fragment mapy, szukane hasło, walutę i datę, przybliżone miejsce i daty wyjazdu (pogoda) oraz wklejone linki do YouTube i TikToka. Zapiski i zdjęcia nie są do nich wysyłane.

## Źródła danych i biblioteki

- Mapy i miejsca: [OpenStreetMap](https://www.openstreetmap.org/copyright), [OpenFreeMap](https://openfreemap.org), [OpenTopoMap](https://opentopomap.org), Esri World Imagery
- Pogoda: [Open-Meteo](https://open-meteo.com)
- Kursy walut: [NBP](https://api.nbp.pl)
- Biblioteki: [Leaflet](https://leafletjs.com) (BSD-2-Clause), [MapLibre GL JS](https://maplibre.org) (BSD-3-Clause), [maplibre-gl-leaflet](https://github.com/maplibre/maplibre-gl-leaflet) (ISC), [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) (MIT), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT)
- Font: [Overpass](https://overpassfont.org) (OFL-1.1)
