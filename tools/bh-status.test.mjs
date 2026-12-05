// „Verfügbarkeit prüfen" (Assets/js/berichtsheft/bh-status.js): Wortwahl je Ergebnis,
// Anteil „100 % in den letzten 5 Min.“, echtes Zeichnen des Blatts (jsdom), keine echten
// Modellnamen im Client, Haken im Modell-Menue des Assistenten.
//   node tools/bh-status.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok    ' + m); } else { fail++; console.log('  FAIL  ' + m); } };
const lies = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');

const QUELLE = lies('Assets/js/berichtsheft/bh-status.js');
const STUFEN = { schnell: { name: 'Kestrel 3.1 Turbo' }, denken: { name: 'Kestrel 3.1 Thinking' }, frei: { name: 'Albatros 2.5 Marathon' } };
const sandbox = { window: {}, document: { documentElement: { lang: 'de' } }, Date };
sandbox.L = (de, en) => sandbox.document.documentElement.lang === 'en' ? en : de;   // wie bh-basis.js
sandbox.window.AIS_CLOUD = { STUFEN };
vm.createContext(sandbox);
vm.runInContext(QUELLE, sandbox);
const S = sandbox.window.BHStatus;
ok(S && typeof S.oeffnen === 'function' && typeof S.menueEintrag === 'function', 'BHStatus.oeffnen + menueEintrag exportiert');

// Gruende = was der Worker seit 05.12.2026 liefert (ok|langsam|ueberlastet|kein-budget|weg|fehler).
// 'fehler' heisst „Daten fehlen“, nicht „Modell down“ → grau. Ein unbekannter Grund (alte
// Worker-Fassung noch 60 s im Edge-Cache) landet ebenfalls dort.
const NB = '\xa0';
const z = S._intern.zustand;
const faelle = [
  [{ ok: true, grund: 'ok', ersatz: false, uptime: 100, fenster: 5 }, 'gut', 'verfügbar', `100${NB}% in den letzten 5${NB}Min.`],
  [{ ok: true, grund: 'langsam', ersatz: false, uptime: 62, fenster: 5 }, 'warn', 'eingeschränkt', `62${NB}% in den letzten 5${NB}Min.`],
  [{ ok: false, grund: 'ueberlastet', ersatz: true, uptime: 12, fenster: 30 }, 'warn', 'überlastet – Ersatzmodell springt ein', `12${NB}% in den letzten 30${NB}Min.`],
  [{ ok: false, grund: 'ueberlastet', ersatz: false, uptime: 3, fenster: 5 }, 'weg', 'gerade gestört', `3${NB}% in den letzten 5${NB}Min.`],
  [{ ok: false, grund: 'kein-budget', ersatz: true, uptime: null }, 'warn', 'Kontingent aufgebraucht – Albatros 2.5 Marathon schreibt', ''],
  [{ ok: false, grund: 'kein-budget', ersatz: false, uptime: null }, 'weg', 'Kontingent aufgebraucht', ''],
  [{ ok: false, grund: 'weg', ersatz: true, uptime: null }, 'warn', 'nicht erreichbar – Ersatzmodell springt ein', ''],
  [{ ok: false, grund: 'weg', ersatz: false, uptime: null }, 'weg', 'gerade nicht erreichbar', ''],
  [{ ok: false, grund: 'fehler', ersatz: false, uptime: null }, 'unklar', 'Status gerade nicht abrufbar', ''],
  [{ ok: false, grund: 'zeitueberschreitung', ersatz: true }, 'unklar', 'Status gerade nicht abrufbar', ''],
];
for (const [ein, ton, wort, anteil] of faelle) {
  const r = z(ein);
  ok(r.ton === ton && r.wort === wort && r.anteil === anteil, `${ein.grund}/${ein.ersatz} → ${r.ton} „${r.wort}“ „${r.anteil}“`);
}
ok(z({ grund: 'ok', uptime: 100 }).anteil.includes('5' + NB + 'Min.'), 'ohne Fenster-Angabe gilt 5 Min.');
sandbox.document.documentElement.lang = 'en';
ok(z({ ok: false, grund: 'ueberlastet', ersatz: true }).wort === 'overloaded – a backup model steps in', 'englisch auf /en/');
ok(z({ grund: 'ok', uptime: 98, fenster: 5 }).anteil === `98% in the last 5${NB}min`, 'Anteil englisch');
ok(/Check availability/.test(S.menueEintrag()), 'Menue-Eintrag englisch');
sandbox.document.documentElement.lang = 'de';
ok(/Verfügbarkeit prüfen/.test(S.menueEintrag()) && /Beta/.test(S.menueEintrag()), 'Menue-Eintrag deutsch mit Beta');
const CODE = QUELLE.split(String.fromCharCode(10)).filter(z => !z.trim().startsWith('//')).join(' ');
ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(CODE), 'keine Emojis im Code (Kommentare ausgenommen)');
ok(/[\u{1F300}-\u{1FAFF}]/u.test(QUELLE), 'Gegenprobe: das Emoji-Muster trifft (Kommentar mit Warnzeichen)');

// Keine echten Modell-/Anbieternamen im Client (Gegenprobe: das Muster trifft ueberhaupt)
const VERBOTEN = /ling-|luna|laguna|nemotron|haiku|mercury|deepseek|ernie|particle|openrouter|inclusionai|poolside|anthropic|openai/i;
ok(VERBOTEN.test('inclusionai/ling-3.0-flash'), 'Gegenprobe: Muster trifft einen echten Namen');
ok(!VERBOTEN.test(QUELLE), 'bh-status.js nennt kein echtes Modell');

// ── Echtes Zeichnen: Blatt oeffnen, /status beantworten, Zeilen lesen ──
// (bis 05.12.2026 rief zeilenHTML() noch das geloeschte sekunden() — der Wortwahl-Test
// oben war gruen, das Blatt warf beim ersten Oeffnen. Deshalb hier der ganze Weg.)
{
  const dom = new JSDOM('<!doctype html><html lang="de"><body><button id="aicModell"></button><div id="aicModellMenue"></div></body></html>',
    { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://myworklog.de/berichtsheft/' });
  const w = dom.window;
  const abrufe = [];
  const ANTWORT = {
    geprueft: new Date().toISOString(), turbo: true,
    stufen: [
      { stufe: 'schnell', ok: true, ms: null, uptime: 100, fenster: 5, grund: 'ok', ersatz: false },
      { stufe: 'denken', ok: true, ms: null, uptime: 71, fenster: 5, grund: 'langsam', ersatz: true },
      { stufe: 'frei', ok: false, ms: null, uptime: null, fenster: null, grund: 'fehler', ersatz: false },
    ],
  };
  w.fetch = async (url) => { abrufe.push(String(url)); return { ok: true, status: 200, json: async () => ANTWORT, headers: { get: () => 'frisch' } }; };
  w.AIS_CLOUD = { STUFEN, CLOUD_PROXY: 'https://ai-proxy.example/' };
  w.L = (de, en) => w.document.documentElement.lang === 'en' ? en : de;
  const fehlerImFenster = [];
  w.addEventListener('error', (e) => fehlerImFenster.push(e.message));
  w.eval(QUELLE);
  let wurf = null;
  try { w.BHStatus.oeffnen(); } catch (e) { wurf = e; }
  ok(!wurf, 'oeffnen() wirft nicht' + (wurf ? ': ' + wurf.message : ''));
  await new Promise(r => setTimeout(r, 30));
  const zeilen = [...w.document.querySelectorAll('.bhs-zeile')].map(li => li.textContent);
  ok(abrufe.length === 1 && abrufe[0] === 'https://ai-proxy.example/status', `genau ein Abruf auf /status: ${abrufe.join(', ')}`);
  ok(zeilen.length === 3, `drei Zeilen gezeichnet (${zeilen.length})`);
  ok(zeilen[0] === `Kestrel 3.1 Turboverfügbar · 100${NB}% in den letzten 5${NB}Min.`, `Turbo-Zeile: ${zeilen[0]}`);
  ok(zeilen[1] === `Kestrel 3.1 Thinkingeingeschränkt · 71${NB}% in den letzten 5${NB}Min.`, `Thinking-Zeile: ${zeilen[1]}`);
  ok(zeilen[2] === 'Albatros 2.5 MarathonStatus gerade nicht abrufbar', `Marathon-Zeile ohne Anteil: ${zeilen[2]}`);
  ok(!/\d,\d s|undefined|NaN|null/.test(zeilen.join(' ')), 'keine Sekunden, kein undefined/NaN/null in den Zeilen');
  ok(w.document.querySelector('.bhs-zustand.is-unklar') && w.document.querySelectorAll('.bhs-zustand.is-gut').length === 1, 'Ton-Klassen gesetzt (gut, unklar)');
  ok(/Gerade geprüft/.test(w.document.querySelector('.bhs-stand').textContent), 'Fuss: „Gerade geprüft“');
  ok(fehlerImFenster.length === 0, 'keine Fehler im Fenster: ' + fehlerImFenster.join(' | '));
  w.BHStatus.schliessen();
  ok(w.document.querySelector('.bhs-blatt').hidden === true, 'schliessen() blendet aus');
}

// Haken im Chat und Ladereihenfolge
const CHAT = lies('Assets/js/berichtsheft/ais-chat.js');
ok(/window\.BHStatus \? BHStatus\.menueEintrag\(\) : ''/.test(CHAT), 'ais-chat.js haengt den Eintrag ins Modell-Menue');
const HTML = lies('pages/berichtsheft/index.html');
const iChat = HTML.indexOf('/Assets/js/berichtsheft/ais-chat.js'), iStatus = HTML.indexOf('/Assets/js/berichtsheft/bh-status.js');
ok(iStatus > 0 && iChat > 0, 'beide Skripte eingebunden');
ok(HTML.includes('/Assets/css/berichtsheft/bh-status.css'), 'CSS eingebunden (absoluter Pfad)');
const CSS = lies('Assets/css/berichtsheft/bh-status.css');
ok(!CSS.includes('bhs-zeit') && !QUELLE.includes('bhs-zeit'), 'Antwortzeit-Spalte ganz entfernt (CSS + JS)');

console.log(`\nbh-status: ${pass} ok, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
