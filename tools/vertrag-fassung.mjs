// ═══ VERTRAG-FASSUNG ═══
// Der Wortlaut, den ein Betrieb annimmt, als Pruefsumme und als Zeile fuer die Datenbank.
//   node tools/vertrag-fassung.mjs            zeigt Fassung und Pruefsumme, Fehler, wenn die Seite eine andere nennt
//   node tools/vertrag-fassung.mjs --setzen   traegt die Pruefsumme in die Seite ein
//   node tools/vertrag-fassung.mjs --sql      INSERT fuer private.vertrag_fassungen
// Eine schon angebotene Fassung nie aendern, sondern data-fassung auf ein neues Datum setzen: die Datenbank lehnt eine
// Annahme ab, deren Pruefsumme nicht zu ihrer Zeile passt.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const SEITE = 'pages/ausbilder/vertrag/index.html';
const ZEICHEN = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };

export function fassung(roh = fs.readFileSync(SEITE, 'utf8')) {
  const s = roh.replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
  const kopf = s.match(/<main[^>]*data-fassung="([^"]+)"[^>]*data-sha256="([^"]+)"[^>]*>/);
  const von = s.indexOf('<h1>'), unter = s.indexOf('<div class="unterschrift"'), anl = s.indexOf('<section class="anlage" id="avAnlage1">'), ende = s.indexOf('<div id="avAnnahme"');
  if (!kopf || !(0 < von && von < unter && unter < anl && anl < ende)) throw new Error('Aufbau der Vertragsseite nicht erkannt');
  // Die Felder werden Platzhalter: Mail und spaetere Anzeige setzen dort die Angaben des Betriebs ein.
  const html = (s.slice(von, unter) + s.slice(anl, ende)).replace(/<textarea[^>]*data-feld="(\w+)"[^>]*><\/textarea>/g, '<b data-feld="$1">{{$1}}</b>').trim();
  const text = html.replace(/<[^>]+>/g, ' ').replace(/&(\w+);/g, (m, n) => ZEICHEN[n] ?? m).replace(/\s+/g, ' ').trim();
  return { name: kopf[1], eingetragen: kopf[2], sha256: createHash('sha256').update(text).digest('hex'), html, text };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = fassung();
  if (process.argv.includes('--setzen')) {
    const roh = fs.readFileSync(SEITE, 'utf8'); fs.writeFileSync(SEITE, roh.replace(/data-sha256="[^"]*"/, `data-sha256="${f.sha256}"`));
    console.log(`${f.name}  ${f.sha256}  eingetragen`);
  } else if (process.argv.includes('--sql')) {
    const q = (t) => `'${t.replace(/'/g, "''")}'`;
    console.log(`insert into private.vertrag_fassungen (fassung, sha256, html) values (${q(f.name)}, ${q(f.sha256)}, ${q(f.html)});`);
  } else {
    console.log(`${f.name}  ${f.sha256}  ${f.eingetragen === f.sha256 ? 'stimmt mit der Seite ueberein' : 'FEHLER: in der Seite steht ' + f.eingetragen}`);
    process.exit(f.eingetragen === f.sha256 ? 0 : 1);
  }
}
