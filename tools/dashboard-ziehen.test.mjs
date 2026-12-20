// Dashboard „Anpassen“: Karten am Griff nach oben/unten ziehen.
//
// Bis 20.12.2026 tauschte dnDragStart, sobald der Zeiger IRGENDEINE andere Karte traf. Ist die
// Ziel-Karte hoeher als die gezogene (Heft 124 px, Woche 485 px), liegt der Zeiger nach dem Tausch
// noch in ihr, und der naechste pointermove tauschte zurueck. Im Browser nachgestellt: Heft nach
// unten tauschte bei Schritt 17, zurueck bei 34, wieder beim Stillhalten — senkrecht klappte es
// beim Nutzer in ~1 von 10 Versuchen. Seitdem wird nur in Zugrichtung getauscht.
//
// jsdom rechnet kein Layout: die Karten bekommen hier eine Stapel-Lage aus ihrer DOM-Reihenfolge
// (volle Breite, echte Hoehen aus dem Nutzer-Dashboard, 18 px Abstand).
// Aufruf: node tools/dashboard-ziehen.test.mjs   (MWL_ROOT=<ordner> fuer Mutationslaeufe)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = process.env.MWL_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

let ok = 0, fehler = 0;
function pruefe(bed, name, ist) { if (bed) ok++; else { fehler++; console.error('FEHLER: ' + name + (ist !== undefined ? '  (ist: ' + ist + ')' : '')); } }

const dom = new JSDOM(lies('components/dashboard/dashboard.html'), { url: 'https://test.invalid/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window, doc = w.document;
w.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });   // reduzierte Bewegung: keine FLIP-Animation
w.Element.prototype.scrollIntoView = function () {};
w.data = { entries: [], settings: {} };
w.save = () => {};

const HOEHE = { heft: 124, week: 485, today: 485, vac: 474, cal: 474 };
w.HTMLElement.prototype.getBoundingClientRect = function () {
  if (!this.classList.contains('dn-mod') || this.hidden) return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
  let y = 0;
  for (const m of doc.querySelectorAll('#dnGrid .dn-mod:not([hidden])')) {
    const h = HOEHE[m.dataset.dnMod] || 300;
    if (m === this) return { left: 0, right: 1000, top: y, bottom: y + h, width: 1000, height: h };
    y += h + 18;
  }
  return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
};

const quelle = lies('components/dashboard/dashboard-neu.js');
const ende = quelle.lastIndexOf('if (document.readyState');
pruefe(ende > 0, 'Gegenprobe: Boot-Block in dashboard-neu.js gefunden');
const api = w.eval(quelle.slice(0, ende) + '\n({ dnLayout, dnSaveLayout, dnApplyLayout, dnSetEdit, dnDragStart })');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const reihe = () => [...doc.querySelectorAll('#dnGrid .dn-mod')].map((m) => m.dataset.dnMod).join(',');
const l0 = api.dnLayout();
l0.order = ['heft', 'week', 'today', 'vac', 'cal'];
l0.hidden = [];
api.dnSaveLayout(l0);
api.dnApplyLayout();
api.dnSetEdit(true);
pruefe(reihe() === 'heft,week,today,vac,cal', 'Ausgangslage Heft, Woche, Heute, Urlaub, Kalender', reihe());

// Ein Zug: Griff anfassen, in Schritten zu einer Hoehe fahren, stillhalten (mit Zittern), loslassen.
async function zieh(id, y0, y1) {
  const grip = doc.querySelector('[data-dn-grip="' + id + '"]');
  const ev = (typ, y) => new w.MouseEvent(typ, { bubbles: true, cancelable: true, clientX: 300, clientY: y });
  let wechsel = 0, vorher = reihe();
  const zaehle = () => { const r = reihe(); if (r !== vorher) { wechsel++; vorher = r; } };
  api.dnDragStart(ev('pointerdown', y0), grip);
  const schritte = 28;
  for (let i = 1; i <= schritte; i++) { grip.dispatchEvent(ev('pointermove', y0 + (y1 - y0) * i / schritte)); zaehle(); await pause(30); }
  for (const z of [2, -2, 1, -1]) { await pause(300); grip.dispatchEvent(ev('pointermove', y1 + z)); zaehle(); }
  grip.dispatchEvent(ev('pointerup', y1));
  return wechsel;
}

// Heft (0–124) nach unten in die Woche (142–627): genau ein Tausch, kein Zuruecktauschen.
let n = await zieh('heft', 20, 300);
pruefe(reihe() === 'week,heft,today,vac,cal', 'Heft nach unten gezogen steht hinter der Woche', reihe());
pruefe(n === 1, 'nach unten genau ein Tausch (vorher hin und her)', n);
pruefe(api.dnLayout().order.join() === 'week,heft,today,vac,cal', 'neue Reihenfolge ist gespeichert', api.dnLayout().order.join());

// Und wieder nach oben: Heft liegt jetzt bei 503–627, die Woche bei 0–485.
n = await zieh('heft', 520, 300);
pruefe(reihe() === 'heft,week,today,vac,cal', 'Heft nach oben gezogen steht wieder vorn', reihe());
pruefe(n === 1, 'nach oben genau ein Tausch', n);

// Durch zwei Karten hindurch: Urlaub (Stapel 3) weit nach oben ueber Heute und Woche.
const yUrlaub = 124 + 18 + 485 + 18 + 485 + 18;
n = await zieh('vac', yUrlaub + 20, 160);
pruefe(reihe().startsWith('heft,vac,'), 'Urlaub ueber zwei Karten nach oben steht hinter dem Heft', reihe());
pruefe(n === 2, 'zwei Karten ueberquert = zwei Tausche', n);

// Gegenprobe: Ziehen innerhalb der eigenen Karte tauscht nichts.
const vorher = reihe();
n = await zieh('week', 300, 380);
pruefe(n === 0 && reihe() === vorher, 'Ziehen innerhalb der eigenen Karte aendert nichts', reihe());

w.close();
console.log(`dashboard-ziehen: ${ok} ok, ${fehler} Fehler`);
if (ok === 0) process.exit(1);
process.exit(fehler ? 1 : 0);
