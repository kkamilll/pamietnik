// Umieszcza pamiętnik na koncie Cloudflare użytkownika. Można uruchamiać wielokrotnie (np. po zmianach w aplikacji).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { polacz, wyslij } from './dane.mjs';

const TU = path.dirname(fileURLToPath(import.meta.url)), GLOWNY = path.dirname(TU), NAZWA = 'pamietnik-podrozy';
const plik = n => path.join(TU, n), KONF = 'wrangler.gotowy.json', WYNIK = plik('wdrozenie.ndjson');
// Argumenty to wyłącznie stałe z tego pliku, więc shell (potrzebny dla npx w Windows) jest tu bezpieczny.
const wr = (args, { cicho, input } = {}) => spawnSync(`npx --yes wrangler@4.177.0 ${args}`, { cwd: TU, shell: true, encoding: 'utf8', input, stdio: [input == null ? 'inherit' : 'pipe', cicho ? 'pipe' : 'inherit', cicho ? 'pipe' : 'inherit'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_OUTPUT_FILE_PATH: WYNIK } });
const krok = t => console.log(`\n=== ${t}`);
const stop = t => { throw new Error(t); };

try {
  krok('1/5 Logowanie do Cloudflare');
  let kto = wr('whoami --json', { cicho: true });
  if (kto.status !== 0 || /"loggedIn":\s*false/.test(kto.stdout)) {
    console.log('Otworzy się przeglądarka. Zaloguj się i kliknij „Allow”.');
    if (wr('login').status !== 0) stop('Logowanie się nie udało.');
  }

  krok('2/5 Miejsce na zdjęcia i filmy');
  const b = wr(`r2 bucket create ${NAZWA}`, { cicho: true }), bt = b.stdout + b.stderr;
  if (b.status !== 0 && !/already exists|10004/i.test(bt)) {
    if (/enable R2|10042/i.test(bt)) stop('Trzeba raz włączyć R2: wejdź na https://dash.cloudflare.com, wybierz „R2 Object Storage” i dokończ aktywację. Potem uruchom ten plik ponownie.');
    stop(bt);
  }
  console.log('Gotowe.');

  krok('3/5 Baza na wyjazdy');
  const baza = () => { const l = wr('d1 list --json', { cicho: true }); if (l.status !== 0) stop(l.stdout + l.stderr); return JSON.parse(l.stdout.slice(l.stdout.indexOf('['))).find(x => x.name === NAZWA)?.uuid; };
  let id = baza();
  if (!id) { const d = wr(`d1 create ${NAZWA} --location weur`, { cicho: true }); id = baza() || stop(d.stdout + d.stderr); }
  const konf = JSON.parse(fs.readFileSync(plik('wrangler.jsonc'), 'utf8'));
  konf.d1_databases[0].database_id = id;
  fs.writeFileSync(plik(KONF), JSON.stringify(konf, null, 2));
  console.log('Gotowe.');

  krok('4/5 Wysyłanie aplikacji');
  fs.rmSync(WYNIK, { force: true });
  if (wr(`deploy -c ${KONF}`).status !== 0) stop('Nie udało się wysłać aplikacji. Szczegóły są powyżej.');
  const cele = fs.readFileSync(WYNIK, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(x => x.type === 'deploy').flatMap(x => x.targets || []);
  const cel = cele.find(t => /workers\.dev/.test(t)) || stop('Nie znam adresu strony. Sprawdź go powyżej.');
  const adres = new URL(/^https?:/.test(cel) ? cel : 'https://' + cel).origin;
  if (!fs.existsSync(plik('haslo.txt'))) {
    const Z = 'abcdefghjkmnpqrstuvwxyz23456789';
    fs.writeFileSync(plik('haslo.txt'), Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => Z[crypto.randomInt(Z.length)]).join('')).join('-'));
  }
  const haslo = fs.readFileSync(plik('haslo.txt'), 'utf8').trim();
  const s = wr(`secret put HASLO -c ${KONF}`, { cicho: true, input: haslo });
  if (s.status !== 0) stop('Nie udało się ustawić hasła: ' + s.stdout + s.stderr);

  krok('5/5 Przenoszenie wyjazdów');
  let api;
  for (let i = 0; !api; i++) { // nowy adres zaczyna działać po chwili
    try { api = await polacz(adres, haslo); } catch (e) { if (i > 40) throw e; if (!i) console.log('Czekam, aż strona zacznie działać…'); await new Promise(r => setTimeout(r, 3000)); }
  }
  await wyslij(api);
  fs.writeFileSync(plik('adres.txt'), adres);
  console.log(`\n\n  GOTOWE\n\n  Adres:  ${adres}\n  Hasło:  ${haslo}\n\n  Hasło jest też zapisane w pliku chmura\\haslo.txt. Nie wysyłaj go obcym.\n  Od teraz start.bat otwiera pamiętnik w internecie.\n`);
} catch (e) { console.error('\nPRZERWANE: ' + e.message + '\n'); process.exitCode = 1; }
