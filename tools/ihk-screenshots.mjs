#!/usr/bin/env node
// ═══ DIE AUFNAHMEN AUF /ihk-berichtsheft/ NEU MACHEN ═══
//
// Drei Bilder unter /Grafiken/ihk/, mit denselben erfundenen Beispieldaten wie
// /about/ (Seed aus tools/about-screenshots.mjs): der Dialog „IHK-Export
// importieren" leer und mit erkannten Wochen, dazu die Vorschau auf dem
// IHK-Vordruck. 1440 x 900, 2x, WebP. Braucht den lokalen Server (Portman, 5001).
//
//   node tools/ihk-screenshots.mjs                → Grafiken/ihk/*.webp, danach bumpen (?v=)
//   node tools/ihk-screenshots.mjs start wochen   → nur Bilder, deren Name das enthaelt
//
// 🔴 Die erkannten Wochen im zweiten Bild sind NICHT aus einer PDF gelesen:
// eine echte IHK-Export-PDF gehoert nicht ins Repo (Name, Betrieb, Texte eines
// echten Azubis). Das Skript fuellt ihkParsedWeeks mit erfundenen Wochen und
// ruft ihkShowResult() — genau die Funktion, die nach dem Auslesen laeuft. Die
// zwei juengsten Wochen liegen auf Wochen des Seeds, damit die Markierung
// „Bereits vorhanden" im Bild steht. Aendert sich die Form von ihkParsedWeeks
// (week, dateFrom, dateTo, hours, status), muss das hier mit.

import { mkdirSync, existsSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const URL_BH = 'http://localhost:5001/berichtsheft/';
const OUT = join(ROOT, 'Grafiken', 'ihk');
const SEED = join(HERE, 'about-screenshots.seed.json');

const seedLauf = spawnSync(process.execPath, [join(HERE, 'about-screenshots.mjs'), '--nur-seed'], { cwd: ROOT, encoding: 'utf8' });
process.stdout.write(seedLauf.stdout); process.stderr.write(seedLauf.stderr);
if (seedLauf.status !== 0 || !existsSync(SEED)) { console.error('Seed fehlt'); process.exit(1); }

// Vor jedem Bild: B2B-Hinweiskarte raus (fuer Nicht-Mitglieder ein Hinweis,
// kein Inhalt) und dem Seiten-Start Zeit lassen.
// Jahreszeit-Deko und Rabattzeile ebenfalls weg: sie sind im Bild abgelaufen, wenn es jemand sieht.
const VORBEREITEN = "document.querySelectorAll('#b2bCard,.pass-aktion,.sv-seite-aus,.wn-seite-aus').forEach(function(e){e.remove();});"
    + "document.documentElement.classList.remove('mwl-silvester-deko','mwl-silvester-seite','mwl-weihnachten-deko','mwl-weihnachten-seite');";
const warte = (body, ms = 600) => `(function(){return new Promise(function(done){setTimeout(function(){${VORBEREITEN}${body}},800);})})()`;

const WOCHEN = `
var rs=reports.slice().sort(function(a,b){return a.dateFrom<b.dateFrom?-1:1;});
function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
var erste=new Date(rs[0].dateFrom+'T00:00:00');
var std=[39.5,40,38.75,40,39.25,40,37.5,40,39,40,38.5,40,40,39.75];
var weeks=[];
for(var i=-2;i<12;i++){
  var m=i<0?new Date(rs[-i-1].dateFrom+'T00:00:00'):new Date(erste.getTime()-7*86400000*(i+1));
  var f=new Date(m);f.setDate(f.getDate()+4);
  weeks.push({week:getWeekNumber(m),year:2,dateFrom:iso(m),dateTo:iso(f),hours:std[i+2],status:i<1?'complete':'signed'});
}
weeks.sort(function(a,b){return a.dateFrom<b.dateFrom?1:-1;});
openIhkImport();
ihkParsedWeeks=weeks;
ihkShowResult({name:'Anna Beispiel',beruf:'Fachinformatikerin für Systemintegration',betrieb:'Musterwerk GmbH'});
setTimeout(function(){done(document.querySelectorAll('.ihk-week-card').length+' Wochen, '+document.querySelectorAll('.ihk-week-card.duplicate').length+' vorhanden');},600);`;

const VORDRUCK = `
var r=reports.filter(function(x){return x.status==='signed';}).sort(function(a,b){return a.dateFrom<b.dateFrom?1:-1;})[0];
openPDFModal(r.id);
// Die Vorschau zeichnet pdf.js, das erst hier geladen wird: auf das Blatt und die vier Miniaturen warten.
var n=0;(function schau(){
  if(document.querySelector('#pdfDocPreview canvas')&&document.querySelectorAll('.pdf-mini canvas').length===4) return setTimeout(function(){done('Vorlage '+_pdfCurrentStyle);},400);
  if(++n>100) return done('FEHLT: keine Vorschau');
  setTimeout(schau,100);
})();`;

// Schritt 1 auf /ihk-berichtsheft/: wo der Import sitzt. Seit dem Heft-Design liegt
// er im Menue "Importieren" (details#hfImport), nicht mehr als eigener Knopf — das
// /about/-Bild des Berichtshefts zeigt ihn deshalb nicht mehr (bis 18.10.2026 nutzte
// die Seite genau dieses Bild). Menue auf und in die Bildmitte scrollen.
const MENUE = `
var m=document.getElementById('hfImport');m.open=true;
var r=m.getBoundingClientRect();window.scrollTo(0,Math.max(0,r.top+scrollY-260));
setTimeout(function(){done('Menue offen: '+m.open);},400);`;

const shots = [
    ['import-menue.webp', warte(MENUE)],
    ['import-start.webp', warte("openIhkImport();setTimeout(function(){done('Dialog offen: '+document.getElementById('ihkImport').classList.contains('active'));},500);")],
    ['import-wochen.webp', warte(WOCHEN)],
    ['vordruck.webp', warte(VORDRUCK)],
];

mkdirSync(OUT, { recursive: true });
const wahl = process.argv.slice(2);
const dran = shots.filter(([datei]) => !wahl.length || wahl.some(w => datei.includes(w)));
if (!dran.length) { console.error('Kein Bild passt auf: ' + wahl.join(' ')); process.exit(1); }
// Gleichzeitig: jedes Bild startet einen eigenen Browser mit eigenem Profil.
const codes = await Promise.all(dran.map(([datei, js]) => new Promise(fertig => {
    spawn(process.execPath, [join(HERE, 'screenshot.mjs'), URL_BH, join(OUT, datei), '--w', '1440', '--h', '900', '--dpr', '2', '--quality', '88', '--seed', SEED, '--wait', '3500', '--js', js], { cwd: ROOT, stdio: 'inherit' })
        .on('close', fertig);
})));
const fehler = codes.filter(c => c !== 0).length;
console.log(fehler ? `${fehler} Aufnahme(n) fehlgeschlagen` : `${dran.length} Aufnahme(n) unter Grafiken/ihk/ — danach bumpen, damit die ?v= wechseln.`);
process.exit(fehler ? 1 : 0);
