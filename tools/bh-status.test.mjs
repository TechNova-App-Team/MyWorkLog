// „Verfügbarkeit prüfen" (Assets/js/berichtsheft/bh-status.js): Wortwahl je Ergebnis,
// keine echten Modellnamen im Client, Haken im Modell-Menue des Assistenten.
//   node tools/bh-status.test.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok    ' + m); } else { fail++; console.log('  FAIL  ' + m); } };
const lies = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');

const QUELLE = lies('Assets/js/berichtsheft/bh-status.js');
const sandbox = { window: {}, document: { documentElement: { lang: 'de' } }, Date };
sandbox.L = (de, en) => sandbox.document.documentElement.lang === 'en' ? en : de;   // wie bh-basis.js
sandbox.window.AIS_CLOUD = { STUFEN: { schnell: { name: 'Kestrel 3.1 Turbo' }, denken: { name: 'Kestrel 3.1 Thinking' }, frei: { name: 'Albatros 2.5 Marathon' } } };
vm.createContext(sandbox);
vm.runInContext(QUELLE, sandbox);
const S = sandbox.window.BHStatus;
ok(S && typeof S.oeffnen === 'function' && typeof S.menueEintrag === 'function', 'BHStatus.oeffnen + menueEintrag exportiert');

const z = S._intern.zustand;
const faelle = [
  [{ ok: true, grund: 'ok', ersatz: false }, 'gut', 'verfügbar'],
  [{ ok: true, grund: 'langsam', ersatz: false }, 'warn', 'langsam'],
  [{ ok: false, grund: 'ueberlastet', ersatz: true }, 'warn', 'überlastet – Ersatzmodell springt ein'],
  [{ ok: false, grund: 'kein-budget', ersatz: true }, 'warn', 'für heute ausgeschöpft – Ersatzmodell springt ein'],
  [{ ok: false, grund: 'zeitueberschreitung', ersatz: true }, 'warn', 'nicht erreichbar – Ersatzmodell springt ein'],
  [{ ok: false, grund: 'fehler', ersatz: false }, 'weg', 'gerade nicht erreichbar'],
  [{ ok: false, grund: 'ueberlastet', ersatz: false }, 'weg', 'gerade nicht erreichbar'],
];
for (const [ein, ton, wort] of faelle) {
  const r = z(ein);
  ok(r.ton === ton && r.wort === wort, `${JSON.stringify(ein)} → ${r.ton} „${r.wort}“`);
}
sandbox.document.documentElement.lang = 'en';
ok(z({ ok: false, grund: 'ueberlastet', ersatz: true }).wort === 'overloaded – a backup model steps in', 'englisch auf /en/');
ok(/Check availability/.test(S.menueEintrag()), 'Menue-Eintrag englisch');
sandbox.document.documentElement.lang = 'de';
ok(/Verfügbarkeit prüfen/.test(S.menueEintrag()) && /Beta/.test(S.menueEintrag()), 'Menue-Eintrag deutsch mit Beta');
const CODE = QUELLE.split(String.fromCharCode(10)).filter(z => !z.trim().startsWith('//')).join(' ');
ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(CODE), 'keine Emojis im Code (Kommentare ausgenommen)');
ok(/[\u{1F300}-\u{1FAFF}]/u.test(QUELLE), 'Gegenprobe: das Emoji-Muster trifft (Kommentar mit Warnzeichen)');

// Keine echten Modell-/Anbieternamen im Client (Gegenprobe: das Muster trifft ueberhaupt)
const VERBOTEN = /ling-|luna|laguna|nemotron|haiku|mercury|openrouter|inclusionai|poolside|anthropic|openai/i;
ok(VERBOTEN.test('inclusionai/ling-3.0-flash'), 'Gegenprobe: Muster trifft einen echten Namen');
ok(!VERBOTEN.test(QUELLE), 'bh-status.js nennt kein echtes Modell');

// Haken im Chat und Ladereihenfolge
const CHAT = lies('Assets/js/berichtsheft/ais-chat.js');
ok(/window\.BHStatus \? BHStatus\.menueEintrag\(\) : ''/.test(CHAT), 'ais-chat.js haengt den Eintrag ins Modell-Menue');
const HTML = lies('pages/berichtsheft/index.html');
const iChat = HTML.indexOf('/Assets/js/berichtsheft/ais-chat.js'), iStatus = HTML.indexOf('/Assets/js/berichtsheft/bh-status.js');
ok(iStatus > 0 && iChat > 0, 'beide Skripte eingebunden');
ok(HTML.includes('/Assets/css/berichtsheft/bh-status.css'), 'CSS eingebunden (absoluter Pfad)');

console.log(`\nbh-status: ${pass} ok, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
