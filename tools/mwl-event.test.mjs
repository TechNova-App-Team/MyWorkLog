// ═══ MWL-EVENT TEST ═══
// Warum es diesen Test gibt: Bis v6.2.4 hiessen sieben Aufrufstellen `uEvent` —
// einen solchen Helfer gab es nie. Weil jede Stelle korrekt
// `if (typeof uEvent === 'function')` prueft, war die Bedingung einfach immer
// falsch: keine Fehlermeldung, kein Log, die Ereignisse fielen still aus.
// Ein typeof-Guard verbirgt einen Tippfehler im Funktionsnamen vollstaendig,
// deshalb pruefen wir den Namen hier von aussen.
//
// Lauf: node tools/mwl-event.test.mjs
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

let pass = 0, fail = 0;
const ok = (n, c) => { c ? (pass++, console.log('  ok    ' + n)) : (fail++, console.log('  FEHLT ' + n)); };
const phInit = readFileSync('Assets/js/ph-init.js', 'utf8');

// ── Echte Domain: PostHog wird initialisiert, mwlEvent muss durchreichen ──
// Das <script> braucht der PostHog-Snippet (er haengt sich vor das erste).
const dom = new JSDOM('<!doctype html><html><body><script></script></body></html>', {
  url: 'https://myworklog.de/berichtsheft/', runScripts: 'outside-only', pretendToBeVisual: true,
});
const w = dom.window;
w.eval(phInit);
ok('ph-init.js definiert window.mwlEvent', typeof w.mwlEvent === 'function');

const captured = [];
w.posthog = { capture: (n, p) => captured.push([n, p]) };
w.mwlEvent('foto_import_opened');
w.mwlEvent('foto_import_applied', { rows: 3 });
ok('mwlEvent reicht an posthog.capture durch', captured.length === 2);
ok('Event-Name kommt an',  captured[0]?.[0] === 'foto_import_opened');
ok('Props kommen an',      captured[1]?.[1]?.rows === 3);
ok('fehlende Props -> {}', JSON.stringify(captured[0]?.[1]) === '{}');

// ── Localhost: PostHog startet bewusst nicht — mwlEvent muss trotzdem
//    existieren und still durchfallen, statt die Seite zu kippen. ──
const dl = new JSDOM('<!doctype html><html><body><script></script></body></html>', {
  url: 'http://localhost:5001/', runScripts: 'outside-only',
});
dl.window.eval(phInit);
ok('Localhost: mwlEvent existiert trotzdem', typeof dl.window.mwlEvent === 'function');
ok('Localhost: PostHog wurde nicht geladen', typeof dl.window.posthog === 'undefined');
let threw = false;
try { dl.window.mwlEvent('x', { a: 1 }); } catch (e) { threw = true; }
ok('ohne posthog: kein Absturz', !threw);

// ── Übersprungene Seitenwechsel zählen nicht als Skriptfehler (13.11.2026) ──
// 163 Meldungen „inline:0 AbortError/InvalidStateError“ seit dem 16.10. kamen aus den
// Cross-Document View Transitions, nicht aus unserem Code (nachgestellt: Wechsel auf „/“).
{
  const gemeldet = [];
  w.mwlEvent = (n, p) => gemeldet.push(p && p.aktion);
  const ablehnung = (name, message) => {
    const ev = new w.Event('unhandledrejection');
    ev.reason = { name, message };
    w.dispatchEvent(ev);
  };
  ablehnung('InvalidStateError', 'Transition was aborted because of invalid state. ViewTransition opt-in disabled');
  ablehnung('AbortError', 'Transition was skipped');
  ok('Seitenwechsel-Ablehnungen werden nicht gemeldet', gemeldet.length === 0);
  ablehnung('AbortError', 'The user aborted a request.');
  ok('Gegenprobe: ein anderer AbortError wird weiter gemeldet', gemeldet.length === 1 && /AbortError/.test(gemeldet[0]));
  const tpl = readFileSync('index.template.html', 'utf8');
  ok('App-Fassung filtert dieselben Ablehnungen', tpl.includes('if (seitenwechsel(r) || ') && /pagereveal/.test(tpl));
}

// ── Die App hat ihre eigene, inline gesetzte Fassung ──
ok('App definiert mwlEvent inline',
   /window\.mwlEvent\s*=\s*function/.test(readFileSync('index.template.html', 'utf8')));

// ── Die reparierten Aufrufstellen: richtiger Name, richtige Anzahl ──
for (const [f, n] of [['components/umfrage/umfrage.js', 3],
                      ['components/urlaubsplaner/urlaubsplaner.js', 1],
                      ['Assets/js/berichtsheft/foto-import.js', 2],
                      // v7.4.2: Einladung erzeugt / eingeloest — in der Funktion,
                      // die die Arbeit tut, nicht im Klick-Handler
                      ['Assets/js/berichtsheft/bh-b2b.js', 2]]) {
  const src = readFileSync(f, 'utf8');
  ok(`${f}: ${n} Aufruf(e), kein uEvent`,
     (src.match(/[^.\w]mwlEvent\(/g) || []).length === n && !src.includes('uEvent'));
}

// ── Audit 18.11.2026: Zugangs-Token im #-Teil/der Query gingen mit $current_url an
//    PostHog. before_send muss sie in BEIDEN Fassungen herausnehmen. ──
for (const [name, quelle, url] of [
  ['ph-init.js', phInit, 'https://myworklog.de/ausbilder/#firma=GEHEIM1'],
  ['index.template.html', (() => { const t = readFileSync('index.template.html', 'utf8');
     const b = t.indexOf('before_send:'), a = t.lastIndexOf('<script>', b) + 8; return t.slice(a, t.indexOf('</script>', b)); })(), 'https://myworklog.de/#p2p=GEHEIM1'],
]) {
  const d = new JSDOM('<!doctype html><html><body><script></script></body></html>', { url, runScripts: 'outside-only' });
  d.window.eval(quelle);
  const init = d.window.posthog && d.window.posthog._i && d.window.posthog._i[0];
  const bs = init && init[1] && init[1].before_send;
  ok(`${name}: before_send gesetzt`, typeof bs === 'function');
  if (typeof bs !== 'function') continue;
  const ev = bs({ event: '$pageview', properties: {
    $current_url: url,
    $session_entry_url: 'https://myworklog.de/ausbilder/?x=1&utm_source=mail&w=GEHEIM2#w=GEHEIM3',
    $initial_current_url: 'https://myworklog.de/ki-verbinden/?authorization_id=GEHEIM4',
    $referrer: 'https://www.google.com/search?q=myworklog',
    $pathname: '/ausbilder/', anzahl: 3,
    // Zweitpruefung 18.11.: verschachtelt (Web-Vitals) und andere eigene Hosts
    $web_vitals_LCP_event: { $current_url: 'https://myworklog.de/ausbilder/#w=GEHEIM5', value: 1200 },
    liste: ['https://www.myworklog.de/#p2p=GEHEIM6'],
  } });
  const p = ev && ev.properties || {};
  ok(`${name}: Ereignis kommt weiter (nicht verworfen)`, !!ev && ev.event === '$pageview');
  ok(`${name}: kein Token mehr in irgendeiner Eigenschaft`, !JSON.stringify(p).includes('GEHEIM'));
  ok(`${name}: Gegenprobe — es gab Token zu entfernen`, JSON.stringify({ url }).includes('GEHEIM'));
  ok(`${name}: Pfad und utm_* bleiben`, p.$session_entry_url === 'https://myworklog.de/ausbilder/?utm_source=mail' && p.$current_url.startsWith('https://myworklog.de/'));
  // Googles Play-Store-Prüfer: 107 von 989 „Besuchern“ in 30 Tagen (27.12.2026)
  for (const [ua, weg] of [['PlayStore-Google', true], ['Google', true],
    ['Mozilla/5.0 (X11; Linux x86_64) Chrome/159.0.8154.58 Safari/537.36 PlayStore-Google', true],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_0 like Mac OS X) GSA/447.9 Mobile/15E148 Safari/604.1', false]]) {
    Object.defineProperty(d.window.navigator, 'userAgent', { value: ua, configurable: true });
    ok(name + ': ' + ua.slice(-22) + (weg ? ' zählt nicht' : ' zählt (Mensch in der Google-App)'),
       (bs({ event: '$pageview', properties: {} }) === null) === weg);
  }
  ok(`${name}: fremde URLs und Zahlen unangetastet`, p.$referrer === 'https://www.google.com/search?q=myworklog' && p.anzahl === 3);
}

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
