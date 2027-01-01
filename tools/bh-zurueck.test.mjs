// ═══ ZURUECK TEST ═══
// Zurueck schliesst im Berichtsheft das oberste Fenster (Assets/js/berichtsheft/bh-zurueck.js). Der Test fuehrt das
// ECHTE Skript in jsdom aus.
// Anlass (01.01.2027): In der App tat unter „Mehr“ kein einziger Eintrag etwas. Der Tipp schloss das Fach, das
// Modul ging daraufhin im Verlauf zurueck, und das brach den gerade begonnenen Seitenwechsel ab.
//
// Lauf: node tools/bh-zurueck.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => readFileSync(path.join(WURZEL, p), 'utf8').split('\r\n').join('\n');
let gut = 0, fehl = 0;
const ok = (n, b, mehr = '') => { if (b) gut++; else { fehl++; console.log('  FEHLER ' + n + (mehr ? '  → ' + mehr : '')); } };
const kurz = () => new Promise((r) => setTimeout(r, 30));

// mitNavigation: Chrome kennt window.navigation, aeltere Safari und Firefox nicht. jsdom auch nicht, deshalb nachgestellt.
function lauf(mitNavigation) {
    const dom = new JSDOM(`<!DOCTYPE html><html><body><aside id="fach">
        <a id="seite" href="/support/">Support</a><a id="neu" href="/support/" target="_blank">neu</a>
        <a id="sprung" href="#unten">unten</a><a id="datei" href="/heft.pdf" download>PDF</a><button id="zu">zu</button></aside></body></html>`,
        { url: 'https://test.invalid/berichtsheft/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
    const w = dom.window, D = w.document, fach = D.getElementById('fach'), schritte = [];
    w.Element.prototype.getClientRects = () => [{}];      // jsdom rechnet kein Layout
    const push = w.history.pushState.bind(w.history);
    w.history.pushState = (...a) => { schritte.push('push'); push(...a); };
    w.history.go = (n) => { schritte.push('go' + n); setTimeout(() => w.dispatchEvent(new w.PopStateEvent('popstate', { state: null })), 0); };
    if (mitNavigation) w.navigation = new w.EventTarget();
    const s = D.createElement('script');
    s.textContent = lies('Assets/js/berichtsheft/bh-zurueck.js');
    D.body.append(s);
    // Klasse und Rolle wie fachAuf(): das Modul lauscht auf die Klasse und erkennt das Fenster an der Rolle.
    const auf = () => { fach.classList.add('offen'); fach.setAttribute('role', 'dialog'); }, zu = () => { fach.classList.remove('offen'); fach.removeAttribute('role'); };
    // Wie ordner.js: erst schliesst der Klick das Fach, danach folgt der Browser dem Link.
    fach.addEventListener('click', zu);
    const tipp = (id) => {
        D.getElementById(id).dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
        if (!mitNavigation || id === 'zu' || id === 'neu') return;
        const e = new w.Event('navigate');
        e.destination = { sameDocument: id === 'sprung' };
        e.downloadRequest = id === 'datei' ? '' : null;
        w.navigation.dispatchEvent(e);
    };
    return { w, auf, tipp, schritte };
}

for (const mit of [true, false]) {
    const wo = mit ? 'mit Navigation API' : 'ohne Navigation API';

    const A = lauf(mit);
    A.auf(); await kurz();
    ok(`${wo}: ein offenes Fach bekommt einen Eintrag im Verlauf`, A.schritte.join() === 'push', A.schritte.join());
    A.tipp('seite'); await kurz();
    ok(`${wo}: ein Link auf eine andere Seite wird nicht durch Zurueck abgebrochen`, A.schritte.join() === 'push', A.schritte.join());

    // Aus dem Zwischenspeicher zurueck: jetzt muss der liegengebliebene Eintrag weg.
    const e = new A.w.Event('pageshow'); Object.defineProperty(e, 'persisted', { value: true });
    A.w.dispatchEvent(e); await kurz();
    ok(`${wo}: nach der Rueckkehr wird aufgeraeumt`, A.schritte.join() === 'push,go-1', A.schritte.join());

    // Gegenproben: bleibt man auf der Seite, muss der Eintrag wie bisher sofort verschwinden.
    for (const id of ['zu', 'neu', 'sprung', 'datei']) {
        const B = lauf(mit);
        B.auf(); await kurz(); B.tipp(id); await kurz();
        ok(`${wo}: „${id}“ bleibt auf der Seite und raeumt auf`, B.schritte.join() === 'push,go-1', B.schritte.join());
    }
}

const C = lauf(true);
C.auf(); await kurz(); C.tipp('seite'); await kurz();
C.w.navigation.dispatchEvent(new C.w.Event('navigateerror')); await kurz();
ok('bricht der Seitenwechsel selbst ab, wird nachgeholt', C.schritte.join() === 'push,go-1', C.schritte.join());

console.log(fehl ? `\n${fehl} FEHLER, ${gut} ok` : `OK  Zurueck im Berichtsheft: ${gut} Pruefungen`);
process.exit(fehl ? 1 : 0);
