// Buduje dist/: ten sam interfejs co w aplikacji, ale serwer zastępuje demo/demo.js.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CSP } from '../wspolne.mjs';

const GLOWNY = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export function zbuduj(cel = path.join(GLOWNY, 'dist')) {
  fs.rmSync(cel, { recursive: true, force: true });
  fs.cpSync(path.join(GLOWNY, 'public'), cel, { recursive: true, filter: f => !/(sw\.js|manifest\.webmanifest)$/.test(f) });
  for (const f of ['demo.js', 'dane.js', 'demo.css']) fs.copyFileSync(path.join(GLOWNY, 'demo', f), path.join(cel, f));
  const zamien = (t, a, b) => { if (!t.includes(a)) throw new Error('Brak w index.html: ' + a); return t.replace(a, b); };
  let h = fs.readFileSync(path.join(cel, 'index.html'), 'utf8').replaceAll('\r\n', '\n');
  h = zamien(h, '<link rel="manifest" href="manifest.webmanifest">\n', '');
  h = zamien(h, '<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP.replace(/; frame-ancestors[^;]*/, '')}">`);
  h = zamien(h, '<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="demo.css">');
  h = zamien(h, '<div id="uklad">', '<p id="demo">Demo na fikcyjnych danych. Zmiany znikają po odświeżeniu. <a href="https://github.com/kkamilll/pamietnik">Kod na GitHubie</a></p>\n<div id="uklad">');
  h = zamien(h, '<script src="scal.js">', '<script src="dane.js"></script>\n<script src="demo.js"></script>\n<script src="scal.js">');
  fs.writeFileSync(path.join(cel, 'index.html'), h);
  return cel;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log('Demo gotowe: ' + zbuduj());
