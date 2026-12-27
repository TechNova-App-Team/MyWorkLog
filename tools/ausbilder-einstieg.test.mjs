/**
 * /ausbilder/ — wer sieht beim Aufruf was?
 *
 * Bis 27.12.2026 bekam jedes angemeldete Konto ohne Betrieb statt der Infoseite sofort das
 * Formular "Ihren Betrieb anlegen", auch wenn nur die Abfrage gescheitert war. Hier laeuft
 * das echte Skript der Seite in jsdom, nur BHB2B ist eine Attrappe.
 *
 *   node tools/ausbilder-einstieg.test.mjs
 */
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const lies = p => readFileSync(p, 'utf8').split('\r\n').join('\n');
const SEITE = lies('pages/ausbilder/index.html');
let ok = 0, fehler = 0;
const ist = (b, was) => { if (b) { ok++; console.log('  ✓ ' + was); } else { fehler++; console.log('  ✗ ' + was); } };
const warte = ms => new Promise(r => setTimeout(r, ms));

async function oeffne({ angemeldet, status = null, lage = 'ok', hash = '', gruenden } = {}) {
    const { window } = new JSDOM(SEITE, {
        url: 'https://test.invalid/ausbilder/' + hash, runScripts: 'outside-only', pretendToBeVisual: true
    });
    window.scrollTo = () => {};
    let bleibt = 0;
    window.document.addEventListener('ab:infoseite', () => { bleibt++; });
    window.BHB2B = {
        angemeldet: () => angemeldet,
        status: async () => status,
        statusLage: () => lage,
        azubiBerichte: async () => null,
        betriebGruenden: gruenden || (async () => 'b1')
    };
    window.eval([...window.document.scripts].find(s => s.textContent.includes('function bootOhneBetrieb(')).textContent);
    await warte(60);
    const d = window.document;
    return {
        window, d, bleibt: () => bleibt,
        info: () => d.getElementById('abIntro').style.display !== 'none',
        formular: () => !!d.getElementById('abkAnlForm') && d.getElementById('abKonto').style.display !== 'none',
        text: () => d.getElementById('abKonto').textContent,
        kopf: () => d.getElementById('abHeadNote').textContent,
        links: () => [...d.querySelectorAll('#abIntro .ab-cta, #abIntro .abi-frist .abi-demo')].map(a => a.getAttribute('href')),
        geh: async h => { window.location.hash = h; await warte(30); }
    };
}

console.log('▶ Abgemeldet');
let s = await oeffne({ angemeldet: false });
ist(s.info() && !s.formular(), 'Infoseite');
ist(s.links().length >= 3 && s.links().every(h => h.includes('cloud=login')), 'Knöpfe führen zur Anmeldung');

console.log('▶ Angemeldet, kein Betrieb');
s = await oeffne({ angemeldet: true });
ist(s.info() && !s.formular(), 'Infoseite statt Formular');
ist(s.bleibt() === 1, 'die Blattreihe wird sofort aufgebaut');
ist(s.links().length >= 3 && s.links().every(h => h === '/ausbilder/#einrichten'), 'Knöpfe führen direkt zum Formular');
const kopfVorher = s.kopf();
await s.geh('einrichten');
ist(!s.info() && s.formular(), 'Klick öffnet das Formular');
await s.geh('');
ist(s.info() && !s.formular() && s.kopf() === kopfVorher, 'Zurück bringt die Infoseite samt Kopfzeile wieder');

ist(/addEventListener\('ab:infoseite', los\)/.test(lies('Assets/js/ausbilder-start.js')), 'ausbilder-start.js hört auf die Meldung');

console.log('▶ Rückkehr von der Anmeldung (#einrichten)');
let gerufen = 0;
s = await oeffne({ angemeldet: true, hash: '#einrichten', gruenden: async () => { gerufen++; return 'b1'; } });
ist(!s.info() && s.formular(), 'Formular ohne weiteren Klick');
ist(!!s.d.querySelector('#abKonto a[href="#"]'), 'Weg zurück zur Infoseite steht da');
ist(s.bleibt() === 0, 'Blattreihe wird hinter dem Formular nicht aufgebaut');
await s.geh('');
ist(s.bleibt() === 1, '… aber beim Zurückgehen');
await s.geh('einrichten');
s.d.getElementById('abkAnlBetrieb').value = 'Musterwerk GmbH';
s.d.getElementById('abkAnlForm').dispatchEvent(new s.window.Event('submit', { cancelable: true }));
await warte(60);
ist(gerufen === 1 && s.window.location.hash === '', 'nach dem Anlegen ist #einrichten aus der Adresse');
const sync = lies('components/core/api-cloud-sync.js');
const zeile = sync.split('\n').find(z => z.includes('location.assign(v.p'));
const ziel = p => new Function('v', 'var z; var location = { assign: function (x) { z = x; } };' + zeile + '; return z;')({ p });
ist(ziel('/ausbilder/') === '/ausbilder/#einrichten' && ziel('/en/ausbilder/') === '/en/ausbilder/#einrichten', 'die App schickt mit #einrichten zurück');
ist(ziel('/klasse/') === '/klasse/', 'andere Seiten bleiben unverändert');

console.log('▶ Azubi-Konto');
s = await oeffne({ angemeldet: true, status: { rolle: 'azubi' } });
ist(s.info(), 'Infoseite');
await s.geh('einrichten');
ist(!s.info() && !s.formular() && s.text().includes('Azubi-Konto'), 'Klick auf Einrichten erklärt, warum es hier nicht geht');

console.log('▶ Ausbilder-Konto');
s = await oeffne({ angemeldet: true, status: { rolle: 'ausbilder' }, hash: '#einrichten' });
ist(!s.info() && !s.formular() && s.d.body.classList.contains('is-konto'), 'Übersicht, kein Formular');
ist(s.window.location.hash === '', '#einrichten verschwindet');

console.log('▶ Mitgliedschaft nicht abrufbar');
s = await oeffne({ angemeldet: true, lage: 'fehler', hash: '#einrichten' });
ist(s.info() && !s.formular(), 'nie das Formular, auch nicht mit #einrichten');
ist(s.kopf().includes('nicht erreichbar'), 'die Kopfzeile sagt es');
s = await oeffne({ angemeldet: true, lage: 'abgemeldet' });
ist(s.info() && s.links().every(h => h.includes('cloud=login')), 'abgelaufene Sitzung: wieder anmelden');

// ── statusLage im echten bh-b2b.js ──────────────────────────────────
console.log('▶ BHB2B.statusLage()');
async function lageBei({ sitzung = true, antwort, session = { user: { id: 'u1' } }, raeumtAuf = false }) {
    const { window } = new JSDOM('<!doctype html><body></body>', { url: 'https://test.invalid/', runScripts: 'outside-only' });
    window.console.warn = () => {};
    const K = 'sb-abc-auth-token';
    if (sitzung) window.localStorage.setItem(K, '{}');
    const kette = {};
    ['select', 'eq', 'order'].forEach(n => { kette[n] = () => kette; });
    kette.limit = async () => { if (antwort instanceof Error) throw antwort; return antwort; };
    window.supabase = { createClient: () => ({
        auth: { getSession: async () => { if (raeumtAuf) window.localStorage.removeItem(K); return { data: { session } }; } },
        from: () => kette
    }) };
    window.eval('var SUPABASE_CONFIG = { URL: "https://abc.supabase.co", ANON_KEY: "x" };\n' + lies('Assets/js/berichtsheft/bh-b2b.js') + '\n;window.__b = BHB2B;');
    const wert = await window.__b.status();
    return (wert === null ? 'null/' : 'wert/') + window.__b.statusLage();
}
ist(await lageBei({ antwort: { data: [], error: null } }) === 'null/ok', 'keine Zeile: sicher kein Betrieb');
ist(await lageBei({ antwort: { data: null, error: { message: 'x' } } }) === 'null/fehler', 'Datenbankfehler');
ist(await lageBei({ antwort: new Error('Failed to fetch') }) === 'null/fehler', 'Netzfehler');
ist(await lageBei({ session: null }) === 'null/fehler', 'Sitzung nur nicht auffrischbar');
ist(await lageBei({ session: null, raeumtAuf: true }) === 'null/abgemeldet', 'Sitzung endgültig tot');
ist(await lageBei({ sitzung: false }) === 'null/abgemeldet', 'keine Sitzung');

console.log(`\n${ok} ok, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
