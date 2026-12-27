#!/usr/bin/env node
/**
 * Zeichnet die Shortcut-Icons (langes Druecken auf das App-Symbol) nach
 * Grafiken/shortcuts/<name>.png und <name>-voll.png.
 *
 *   node tools/shortcut-icons.mjs            schreibt alle
 *   node tools/shortcut-icons.mjs --bogen x.png   Kontaktbogen zum Ansehen
 *
 * Warum PNG: Chrome nimmt fuer Shortcuts im Web-Manifest kein SVG, die alten
 * Icons kamen in der installierten Web-App also nie an.
 * Warum zwei Fassungen: `<name>.png` (purpose any) traegt seine Form selbst,
 * `<name>-voll.png` (maskable) ist randlos. Ohne maskable setzt Android das Icon
 * verkleinert auf einen weissen Kreis (so sah es bis 1.0.4 aus).
 *
 * Live liegen /Grafiken/ ein Jahr lang immutable im Cache: ein geaendertes Icon braucht einen neuen Dateinamen.
 *
 * Formsprache = App-Zeichen (favicon.svg): Graphit, dicker heller Strich mit
 * runden Enden, dazu EIN Punkt. Keine Farbe je Funktion.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ZIEL = join(ROOT, 'Grafiken', 'shortcuts');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

// Feld 96 x 96. Die Zeichen bleiben in der Mitte von 48 x 48: maskable schneidet
// bis auf einen Kreis mit 80 % Durchmesser, Android zeigt davon nochmal weniger.
const P = 'fill="none" stroke="url(#s)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"';
const punkt = (x, y, r = 4.6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#s)"/>`;
export const ZEICHEN = {
  // Aufgeschlagenes Heft, bewusst ohne den Punkt der anderen: an einer offenen Ecke las er
  // sich mit dem Rand zusammen als „i“, in der Textzeile sah das Blatt aus wie ein Taschenrechner.
  berichtsheft: `<path ${P} d="M48 67.5c-5-5-11-6-19.5-6V32c8.5 0 14.5 1.5 19.5 6.5 5-5 11-6.5 19.5-6.5v29.5c-8.5 0-14.5 1-19.5 6zM48 39v27"/>`,
  // Zifferblatt des App-Zeichens mit Zeiger.
  timer: `<path ${P} d="M48 27a21 21 0 1 1-21 21"/>${punkt(33.2, 33.2)}<path ${P} stroke-width="6" d="M48 38v10l7 5"/>`,
  // Stift, dahinter der Punkt, den er gerade gesetzt hat.
  eintrag: `<path ${P} d="M58.5 28.8a5.6 5.6 0 0 1 8 8L43 60.3l-11 3 3-11z"/>${punkt(64, 64)}`,
  // Haken, dessen kurzer Schenkel am Punkt beginnt.
  aufgaben: `<path ${P} d="M37.5 55l8 8 22-26"/>${punkt(28.5, 45.5)}`,
};

const svg = (zeichen, form) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="100%" height="100%" style="display:block">
<defs>
<linearGradient id="g" x1="8" y1="0" x2="88" y2="96" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#4b4b54"/><stop offset=".55" stop-color="#2a2a30"/><stop offset="1" stop-color="#121215"/></linearGradient>
<linearGradient id="s" x1="28" y1="26" x2="68" y2="70" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#e2e2e6"/><stop offset="1" stop-color="#b4b4bc"/></linearGradient>
</defs>
<rect width="96" height="96" rx="${form === 'voll' ? 0 : 27}" fill="url(#g)"/>${zeichen}</svg>`;

function rendern(html, breite, hoehe, ziel, durchsichtig) {
  const tmp = mkdtempSync(join(tmpdir(), 'mwl-icons-'));
  const seite = join(tmp, 'seite.html'), roh = join(tmp, 'aus.png');
  writeFileSync(seite, `<!doctype html><meta charset="utf-8"><body style="margin:0;background:${durchsichtig ? 'transparent' : '#8d8f98'}">${html}`);
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    ...(durchsichtig ? ['--default-background-color=00000000'] : []),
    `--window-size=${breite},${hoehe}`, '--screenshot=' + roh, 'file:///' + seite.split('\\').join('/')], { stdio: 'ignore' });
  copyFileSync(roh, ziel);
  rmSync(tmp, { recursive: true, force: true });
}

const bogen = process.argv.indexOf('--bogen');
if (bogen > 0) {
  // Links gross, dann so, wie es das Startmenue zeigt: Kreis, 44 px, hell und dunkel.
  const zeile = (name) => {
    const voll = svg(ZEICHEN[name], 'voll');
    const kreis = (px) => `<div style="width:${px}px;height:${px}px;border-radius:50%;overflow:hidden"><div style="width:150%;height:150%;margin:-25%">${voll}</div></div>`;
    const menue = (bg, fg) => `<div style="display:flex;align-items:center;gap:14px;width:230px;padding:12px 16px;background:${bg};color:${fg};font:17px Roboto,Arial">${kreis(44)}${name}</div>`;
    return `<div style="display:flex;gap:24px;align-items:center;padding:12px 20px"><div style="width:150px;height:150px">${svg(ZEICHEN[name], 'any')}</div>${kreis(110)}${menue('#eeecf6', '#1b1b20')}${menue('#24242a', '#f2f2f5')}</div>`;
  };
  rendern(Object.keys(ZEICHEN).map(zeile).join(''), 900, 700, resolve(process.argv[bogen + 1]), false);
} else {
  mkdirSync(ZIEL, { recursive: true });
  for (const [name, z] of Object.entries(ZEICHEN)) {
    for (const form of ['any', 'voll']) {
      const datei = join(ZIEL, name + (form === 'voll' ? '-voll' : '') + '.png');
      rendern(`<div style="width:192px;height:192px">${svg(z, form)}</div>`, 192, 192, datei, true);
      console.log('geschrieben', datei);
    }
  }
}
