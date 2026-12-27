// Beide Formulare an den Entwickler (Kontaktfenster, /support/): keine Nachricht darf still verschwinden.
// Anlass 27.12.2026 (Codex-Pruefung): „Nachricht gesendet“ ohne Versand, und Text, der waehrend des
// Sendens dazukam, war danach weg.
//   node tools/kontakt-senden.test.mjs
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

let gut = 0, fehl = 0;
const ok = (c, m) => { if (c) { gut++; console.log('  OK   ' + m); } else { fehl++; console.log('  FAIL ' + m); } };
const lies = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const warte = ms => new Promise(r => setTimeout(r, ms));

function seite(html, skript, pfad) {
    const dom = new JSDOM(html, { url: 'https://myworklog.de' + pfad, runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window, rufe = [];
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
    w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {} }));
    w.console.warn = () => {};
    // Antwort von Hand ausloesen, damit man „waehrend des Sendens“ pruefen kann.
    w.fetch = (u, o) => String(u).includes('/kontakt')
        ? new Promise(ja => rufe.push({ daten: JSON.parse(o.body), antworte: (s, j) => ja({ ok: s < 400, status: s, json: async () => j }) }))
        : Promise.reject(new Error('kein Netz im Test'));
    w.eval(skript);
    w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
    return { w, d: w.document, rufe };
}

// ── Kontaktfenster ──
const kontakt = lies('Assets/js/kontakt.js');
const fenster = (vorher) => {
    const s = seite('<!DOCTYPE html><html lang="de"><head></head><body></body></html>', kontakt, '/preise/');
    s.w.mwlKontakt('frage', 'test');
    const g = id => s.d.getElementById(id);
    g('mwlKText').value = 'Erste Zeile'; g('mwlKMail').value = 'a@example.com'; g('mwlKOk').checked = true;
    if (vorher) vorher(s);
    const los = () => s.d.querySelector('dialog.mwl-k form').dispatchEvent(new s.w.Event('submit', { bubbles: true, cancelable: true }));
    los();
    return { ...s, g, los, fertig: () => !!s.d.querySelector('.mwl-k-fertig') };
};
let f = fenster();
ok(f.rufe.length === 1 && f.rufe[0].daten.nachricht === 'Erste Zeile' && f.rufe[0].daten.art === 'frage', 'Kontaktfenster: Nachricht geht raus');
ok(f.g('mwlKText').readOnly && f.g('mwlKMail').readOnly, 'waehrend des Sendens sind die Felder gesperrt');
ok(!f.fertig(), 'vor der Antwort des Servers kein „gesendet“');
f.rufe[0].antworte(200, { ok: true }); await warte(20);
ok(f.fertig(), 'nach der Zusage „gesendet“');

for (const [status, grund, wort] of [[502, 'versand_gescheitert', 'nicht geklappt'], [429, 'zu_viele', 'zu viele Nachrichten'], [400, 'adresse', 'E-Mail-Adresse'], [200, undefined, 'nicht geklappt']]) {
    f = fenster(); f.rufe[0].antworte(status, { ok: false, grund }); await warte(20);
    ok(!f.fertig() && f.g('mwlKText').value === 'Erste Zeile' && !f.g('mwlKText').readOnly && f.g('mwlKStatus').textContent.includes(wort), 'Server sagt nein (' + status + '): Text bleibt, Feld wieder frei, Grund steht da');
}

// Das versteckte Feld fuellt manchmal der Browser oder ein Passwort-Manager, nicht nur ein Bot.
f = fenster(s => { s.d.querySelector('dialog.mwl-k [name=website]').value = 'https://example.com'; });
ok(f.rufe.length === 0 && !f.fertig(), 'verstecktes Feld gefuellt: nichts gesendet und auch nicht „gesendet“ behauptet');
ok(f.g('mwlKText').value === 'Erste Zeile' && f.g('mwlKStatus').textContent.includes('nochmal'), 'der Text bleibt, die Meldung sagt „nochmal“');
f.los();
ok(f.rufe.length === 1, 'beim zweiten Versuch geht die Nachricht raus');

// ── Support-Formular ──
const html = lies('pages/support/index.html').replace(/<script[^]*?<[/]script>/g, '');
const formular = () => {
    const s = seite(html, lies('Assets/js/support.js'), '/support/');
    const g = id => s.d.getElementById(id);
    g('spText').value = 'Idee A'; g('spMail').value = 'a@example.com'; g('spConsent').checked = true;
    g('spForm').dispatchEvent(new s.w.Event('submit', { bubbles: true, cancelable: true }));
    return { ...s, g };
};
f = formular();
ok(f.rufe.length === 1 && f.rufe[0].daten.nachricht === 'Idee A', 'Support: Nachricht geht raus');
ok(f.g('spText').readOnly && f.g('spMail').readOnly, 'Support: Felder waehrend des Sendens gesperrt');
f.rufe[0].antworte(200, { ok: true }); await warte(20);
ok(f.g('spText').value === '' && !f.g('spText').readOnly && f.g('spStatus').textContent.includes('Gesendet'), 'Support: danach leer und wieder frei');
f = formular(); f.rufe[0].antworte(502, { ok: false, grund: 'versand_gescheitert' }); await warte(20);
ok(f.g('spText').value === 'Idee A' && !f.g('spText').readOnly && f.g('spStatus').textContent.includes('nicht geklappt'), 'Support: Fehler, Text bleibt, Feld wieder frei');

console.log(fehl ? '\n✗ ' + fehl + ' fehlgeschlagen' : '\n✓ ' + gut + ' ok');
process.exit(fehl ? 1 : 0);
