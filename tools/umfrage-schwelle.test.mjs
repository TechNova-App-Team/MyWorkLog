// Prueft die Nutzungs-Schwelle, ab der die Preis-Umfrage ueberhaupt erscheinen darf.
//
// WARUM DAS EINEN TEST BRAUCHT: beides ist eine Regel ueber ABWESENHEIT — die
// richtige Fassung zeigt nichts. Faellt die Schwelle irgendwann weg, sieht die
// Seite fuer den Entwickler (der immer Daten hat) exakt gleich aus, und der
// Fehler trifft nur Fremde beim allerersten Besuch. Genau die Sorte, die
// niemandem auffaellt, bis sie Reichweite kostet.
//
// Aufruf:  node tools/umfrage-schwelle.test.mjs

import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const UMFRAGE = 'components/umfrage/umfrage.js';
// Seit v6.5.0 liegt die Logik der Berichtsheft-Seite in eigenen Dateien; vorher
// stand alles inline in pages/berichtsheft/index.html.
const UEBERSICHT = 'Assets/js/berichtsheft/bh-uebersicht.js';

let ok = 0;
const fehler = [];
function pruefe(name, bedingung, detail) {
  if (bedingung) { ok++; console.log('  ok    ' + name); }
  else { fehler.push(name + (detail ? ' — ' + detail : '')); console.log('  FEHL  ' + name + (detail ? ' — ' + detail : '')); }
}

// ── Teil 1: der Banner ───────────────────────────────────────────────────────
// umfrage.js laeuft als IIFE und exportiert nur ueber window. Also im DOM laden
// und ueber window.umfApplyBanner testen — das ist auch der Weg, den die Seiten
// selbst nehmen.
// Seit 25.12.2026 ist die Umfrage beendet (UMF_AKTIV = false). Die Schwelle wird mit eingeschaltetem
// Schalter geprueft, damit sie stimmt, falls die Umfrage mit neuer Frage wiederkommt.
const original = fs.readFileSync(UMFRAGE, 'utf8');
const quelle = original.replace(/(const UMF_AKTIV\s*=\s*)false;/, '$1true;');

function bannerBei(bestand, code = quelle) {
  const dom = new JSDOM('<!doctype html><body><div id="umfrageBanner" style="display:none"></div></body>', {
    url: 'https://myworklog.de/berichtsheft/', runScripts: 'outside-only',
  });
  const w = dom.window;
  // localStorage-Attrappe: nur was `bestand` nennt, sonst null.
  Object.defineProperty(w, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => (k in bestand ? bestand[k] : null),
      setItem: () => {}, removeItem: () => {},
    },
  });
  w.eval(code);
  w.umfApplyBanner();
  return w.document.getElementById('umfrageBanner').style.display;
}

console.log('\nUmfrage-Banner');
pruefe('Erstbesucher ohne jeden Bestand sieht ihn nicht',
  bannerBei({}) === 'none');
pruefe('leere Listen zaehlen nicht als Nutzung',
  bannerBei({ berichtsheft_reports: '[]', tg_pro_data: '{"entries":[]}' }) === 'none');
pruefe('Umfrage ist beendet: auch mit Bestand kein Banner',
  quelle !== original && bannerBei({ berichtsheft_reports: '[{"id":"x"}]' }, original) === 'none');
pruefe('ein Bericht reicht',
  bannerBei({ berichtsheft_reports: '[{"id":"x"}]' }) === 'flex');
pruefe('Zeiterfassungs-Eintraege reichen auch (die Datei laeuft auf vier Seiten)',
  bannerBei({ tg_pro_data: '{"entries":[{"date":"2026-08-24"}]}' }) === 'flex');
pruefe('kaputtes JSON fuehrt nicht zum Anzeigen',
  bannerBei({ berichtsheft_reports: '{kaputt', tg_pro_data: '{kaputt' }) === 'none');
pruefe('wer abgelehnt hat, sieht ihn trotz Nutzung nicht',
  bannerBei({ berichtsheft_reports: '[{"id":"x"}]', mwl_umfrage_dismissed: '2026-08-30' }) === 'none');
pruefe('wer abgestimmt hat, sieht ihn trotz Nutzung nicht',
  bannerBei({ berichtsheft_reports: '[{"id":"x"}]', mwl_umfrage_voted: '2026-08-30' }) === 'none');

// Teil 2 (Cloud-KI-Ankuendigung, cv2-hinweis.js) ist seit v8.5.12 weg: der Dialog wurde
// durch eine Ankuendigung im Chat ersetzt (ais-chat.js hinweisHTML), die nur dort steht,
// wo jemand die KI schon benutzt — eine Schwelle braucht sie nicht.

// ── Teil 3: der Nachzieher ───────────────────────────────────────────────────
// Der Banner wird sonst nur beim Laden ausgewertet. Wer seinen ersten Bericht in
// derselben Sitzung anlegt, saehe ihn erst beim naechsten Aufruf.
console.log('\nNachzieher beim Speichern');
const uebersicht = fs.readFileSync(UEBERSICHT, 'utf8');
const speicher = uebersicht.slice(uebersicht.indexOf('function saveToStorage()'));
pruefe('saveToStorage() wertet den Banner neu aus',
  /umfApplyBanner\(\)/.test(speicher.slice(0, speicher.indexOf('function updateUI'))),
  'sonst erscheint der Banner erst beim naechsten Laden');
pruefe('der Name existiert wirklich (typeof-Guard verbirgt sonst einen Tippfehler)',
  /window\.umfApplyBanner\s*=/.test(quelle));

console.log(`\n${ok} bestanden, ${fehler.length} fehlgeschlagen`);
process.exit(fehler.length ? 1 : 0);
