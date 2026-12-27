// „Alle Wochen" am PC (Assets/js/berichtsheft/bh-doppelseite.js): welche Woche auf welcher Seite liegt,
// Blaettern, Greifen, Klicken, weite Wege, Wechsel zur Handy-Fassung.
// Lauf: node tools/doppelseite.test.mjs
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { funktion } from './berichtsheft-laden.mjs';

let fehler = 0;
const ok = (b, msg) => { console.log((b ? '  ok   ' : '  FAIL ') + msg); if (!b) fehler++; };
const eq = (msg, ist, soll) => ok(ist === soll, msg + (ist === soll ? '' : ' (ist ' + JSON.stringify(ist) + ', soll ' + JSON.stringify(soll) + ')'));
const lies = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
const warte = (ms) => new Promise(r => setTimeout(r, ms));
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const woche = (n, o = {}) => ({ id: 'r' + n, mode: 'daily', dateFrom: ymd(new Date(2025, 8, 1 + 7 * n)), status: 'complete', dailyActivities: { monday: '• Woche ' + n + ' Montag', friday: 'Freitag ' + n }, ...o });
const wochen = (n) => Array.from({ length: n }, (_, i) => woche(i));

const BREITE = 1440, HOEHE = 760, LANG = 'LANGTEXT';
function neueWelt(reports, { ruhig = false } = {}) {
    const dom = new JSDOM('<!doctype html><html><body><button id="knopf">Alle Wochen</button><div id="viewModal"><button>zu</button></div><div id="reportModal"></div></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window, rufe = [], lage = { einzeln: false }, waechter = [];
    w.addEventListener('error', (e) => { ok(false, 'JS-Fehler: ' + e.message); });
    w.matchMedia = (q) => ({ matches: /reduced-motion/.test(q) ? ruhig : lage.einzeln && /max-width: 900px/.test(q) });
    w.ResizeObserver = class { constructor(f) { waechter.push(f); } observe() {} };
    w.L = (de) => de;
    w.escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    w.bhTextHtml = (t) => String(t).split('\n').map(z => '<div class="bt-z">' + w.escapeHtml(z) + '</div>').join('');
    w.bhStunden = String;
    w.bhAusbildungsZeitraum = () => ({ beginn: null, ende: null });
    w.hfUnterschriften = () => '<div class="hf-unterschrift"></div>';
    w.hfStempel = () => '';
    w.hfVorschau = (r) => (r.dailyActivities || {}).monday || '';
    w.hfPdfCfg = () => ({ name: '<img src=x>', beruf: 'Koch', betrieb: '', beginn: '2025-09-01', ende: '2028-08-31' });
    w.viewReport = (id) => rufe.push('lesen ' + id);
    w.neueWoche = (kw, jahr) => rufe.push('neu ' + kw + '/' + jahr);
    w.eval('var DAYS = ' + JSON.stringify(['monday', 'tuesday', 'wednesday', 'thursday', 'friday'].map(key => ({ key }))) + ', WOCHENENDE = [{ key: "saturday" }, { key: "sunday" }];');
    w.eval('var reports = ' + JSON.stringify(reports) + ';');
    for (const n of ['hfMontag', 'hfYMD', 'hfZeitraumText', 'hfRotstift']) w.eval(funktion('bh-uebersicht.js', n));
    for (const n of ['getWeekNumber', 'isoWeekYear']) w.eval(funktion('bh-bericht.js', n));
    w.eval(lies('Assets/js/berichtsheft/bh-uebersicht.js').split('\n').find(z => z.startsWith('function hfAusDatum(')));
    // Ohne Layout in jsdom: Masse von Hand. Eine Seite mit LANGTEXT ist hoeher als das Blatt
    const P = w.HTMLElement.prototype;
    Object.defineProperty(P, 'clientWidth', { get() { return BREITE; } });
    Object.defineProperty(P, 'clientHeight', { get() { return this.id === 'wbTisch' ? HOEHE : this.className === 'wd-rolle' ? 600 : 56; } });
    Object.defineProperty(P, 'scrollHeight', { get() { return this.textContent.includes(LANG) ? 2000 : 300; } });
    P.scrollTo = function (o) { this.scrollLeft = o.left; };
    P.setPointerCapture = () => {};
    P.getBoundingClientRect = function () { const b = this.id === 'wdHeft' ? 2 * (parseInt(this.style.getPropertyValue('--wd-b')) || 0) : BREITE; return { left: (BREITE - b) / 2, top: 0, width: b, height: HOEHE }; };
    w.HTMLCanvasElement.prototype.getContext = () => ({ setTransform() {}, clearRect() {}, fillRect() {} });
    w.eval(lies('Assets/js/berichtsheft/bh-doppelseite.js'));
    w.eval(lies('Assets/js/berichtsheft/bh-wochenbuch.js'));
    const K = w.BHWochenbuch._intern, d = w.document;
    const x = {
        w, d, rufe, lage, B: w.BHWochenbuch, K, D: () => K.doppel(), I: () => K.doppel()._intern,
        links: () => d.querySelector('.wd-seite.is-links'), rechts: () => d.querySelector('.wd-seite.is-rechts'),
        groesse: () => waechter.forEach(f => f()),
        ruht: async () => { for (let i = 0; i < 80 && !K.doppel()._intern.ruht(); i++) await warte(50); return K.doppel()._intern.ruht(); },
        zeiger: (el, art, px, o = {}) => { const e = new w.Event(art, { bubbles: true }); Object.assign(e, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: px, clientY: 300, ...o }); el.dispatchEvent(e); },
        mitteX: BREITE / 2
    };
    return x;
}

// ── Seitenfolge: jede Woche genau einmal, die juengste immer rechts, vorn das Deckblatt ──
{
    let geprueft = 0;
    const schlecht = [];
    for (let n = 1; n <= 9; n++) {
        const x = neueWelt(wochen(n), { ruhig: true });
        x.B.oeffnen();
        const f = x.I().folge(), da = f.filter(e => e.art === 'woche').map(e => e.i);
        if (f.length % 2 || f[f.length - 1].i !== n - 1 || da.join() !== wochen(n).map((_, i) => i).join() || f.filter(e => e.art === 'deck').length !== 1) schlecht.push(n);
        if (!x.rechts().textContent.includes('Woche ' + (n - 1) + ' Montag')) schlecht.push(n + ' liegt nicht rechts');
        geprueft++;
    }
    eq('1 bis 9 Wochen: jede einmal, die juengste rechts', schlecht.join(', '), '');
    eq('es wurde ueberhaupt geprueft', geprueft, 9);
}

// ── Oeffnen und blaettern ──
{
    const x = neueWelt(wochen(10));
    x.B.oeffnen();
    ok(!x.I().ruht() && x.I().luft().length > 0, 'beim Oeffnen blaettert das Heft vor');
    ok(await x.ruht(), 'und kommt zur Ruhe');
    eq('offen liegen die beiden juengsten Wochen', x.I().wochen().join(), '8,9');
    ok(/Woche 8 Montag/.test(x.links().textContent) && /Freitag 8/.test(x.links().textContent), 'links der volle Text der aelteren');
    ok(/Woche 9 Montag/.test(x.rechts().textContent) && /Freitag 9/.test(x.rechts().textContent), 'rechts der volle Text der juengsten');
    eq('oben steht, welche', x.d.getElementById('wbZahl').textContent, '9 und 10 von 10');
    ok(x.d.getElementById('wbVor').disabled && !x.d.getElementById('wbZurueck').disabled, 'am Ende geht es nur zurueck');
    eq('nach dem Landen bleibt kein Blatt in der Luft', x.d.querySelectorAll('.wd-blatt').length, 0);

    x.D().lupfe(-1);
    ok(x.I().luft().length === 1, 'beim Beruehren des Randes hebt sich die Seite');
    x.links().querySelector('.wd-auf').click();
    eq('der Knopf oeffnet die angehobene Woche, nicht die darunter', x.rufe.pop(), 'lesen r8');
    x.d.getElementById('wbZurueck').click();
    eq('Pfeil: ein Blatt fliegt', x.I().luft().length, 1);
    eq('darunter liegt links schon die Zielseite', x.links().querySelector('.wb-kw').textContent.trim(), 'KW ' + x.w.getWeekNumber(new Date(2025, 8, 1 + 42)));
    ok(await x.ruht(), 'es landet');
    eq('zwei Wochen weiter vorn', x.I().wochen().join(), '6,7');

    // Zweimal schnell hintereinander, dann zurueck, bevor etwas gelandet ist
    x.D().vor(-1); x.D().vor(-1); await warte(60); x.D().vor(1);
    ok(await x.ruht(), 'Richtungswechsel im Flug kommt zur Ruhe');
    eq('und landet, wo die Klicks hinfuehren', x.I().wochen().join(), '4,5');
    ok(/Freitag 4/.test(x.links().textContent) && /Freitag 5/.test(x.rechts().textContent), 'mit vollem Text');

    x.D().vor(-99);
    ok(await x.ruht(), 'ganz nach vorn');
    ok(/Berichtsheft/.test(x.links().textContent + x.rechts().textContent) && x.d.getElementById('wbZurueck').disabled, 'vorn liegt das Deckblatt, davor kommt nichts');
    ok(!x.d.querySelector('#hfBuch img') && x.d.querySelector('.wd-deck').textContent.includes('<img src=x>'), 'der Name auf dem Deckblatt bleibt Text');
    ok(!/Betrieb/.test(x.d.querySelector('.wd-deck').textContent) && /September 2025 bis August 2028/.test(x.d.querySelector('.wd-deck').textContent), 'leere Angaben fehlen, die Ausbildungszeit steht da');
}

// ── Oeffnen: welche Woche gemeint ist ──
{
    const x = neueWelt(wochen(10), { ruhig: true });
    x.B.oeffnen();
    const heft = x.d.getElementById('wdHeft');
    const b = x.I().mass().B;
    x.links().querySelector('[data-wb="auf"]').click();
    eq('Knopf links oeffnet die linke Woche', x.rufe.pop(), 'lesen r8');
    x.rechts().querySelector('[data-wb="auf"]').click();
    eq('Knopf rechts die rechte', x.rufe.pop(), 'lesen r9');
    const klick = (px) => { x.zeiger(heft, 'pointerdown', px); x.zeiger(heft, 'pointerup', px); };
    klick(x.mitteX - 200);
    eq('Klick auf die linke Seite', x.rufe.pop(), 'lesen r8');
    klick(x.mitteX + 200);
    eq('Klick auf die rechte Seite', x.rufe.pop(), 'lesen r9');
    klick(x.mitteX - b + 20);
    ok(!x.rufe.length && x.I().wochen().join() === '6,7', 'Klick auf den linken Rand blaettert und oeffnet nichts');
    x.zeiger(heft, 'pointerdown', x.mitteX - 200, { button: 2 }); x.zeiger(heft, 'pointerup', x.mitteX - 200, { button: 2 });
    ok(!x.rufe.length, 'Rechtsklick oeffnet nichts');
    x.zeiger(heft, 'pointerdown', x.mitteX - 200);
    x.zeiger(heft, 'pointermove', x.mitteX + 200);
    x.zeiger(heft, 'pointerup', x.mitteX + 200);
    ok(x.I().ruht() && x.I().wochen().join() === '4,5' && !x.rufe.length, 'reduzierte Bewegung: Ziehen blaettert ohne Flug und ohne Oeffnen');
    x.d.getElementById('wbZurueck').focus();
    x.D().an(false);
    eq('am Anschlag bleibt der Fokus im Heft', x.d.activeElement.id, 'wbSchnitt');
    x.d.activeElement.dispatchEvent(new x.w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    eq('Pfeiltasten greifen auch nach dem Anschlag', x.I().wochen().join(), '0,1');
}

// ── Eine Seite greifen ──
{
    const x = neueWelt(wochen(10));
    x.B.oeffnen(); await x.ruht();
    x.D().vor(-2); await x.ruht();
    const heft = x.d.getElementById('wdHeft'), b = x.I().mass().B, a = x.I().aufschlag();
    const zieh = async (von, nach, pause = 0) => {
        x.zeiger(heft, 'pointerdown', von);
        for (let i = 1; i <= 8; i++) { x.zeiger(heft, 'pointermove', von + (nach - von) * i / 8); await warte(12); }
        const p = x.I().luft().length ? x.I().luft()[0].p : -1;
        if (pause) await warte(pause);
        x.zeiger(heft, 'pointerup', nach);
        return p;
    };
    const p = await zieh(x.mitteX + b - 100, x.mitteX, 150);
    ok(Math.abs(p - 0.5) < 0.06, 'die Seite steht unter der Maus: ueber dem Falz senkrecht (p = ' + p.toFixed(2) + ')');
    await x.ruht();
    await zieh(x.mitteX + b - 100, x.mitteX - b * 0.7, 150); await x.ruht();
    ok(x.I().aufschlag() > a, 'ueber die Mitte gezogen: umgeblaettert');
    const vorher = x.I().aufschlag();
    await zieh(x.mitteX - b + 100, x.mitteX - b + 190, 150); await x.ruht();
    eq('kurz angehoben und losgelassen: faellt zurueck', x.I().aufschlag(), vorher);
    ok(!x.rufe.length, 'Ziehen oeffnet keine Woche');
    x.zeiger(heft, 'pointerdown', x.mitteX + 100);
    x.zeiger(heft, 'pointermove', x.mitteX + 40);
    x.zeiger(heft, 'pointercancel', x.mitteX + 40);
    ok(await x.ruht(), 'abgebrochenes Ziehen laesst nichts in der Luft haengen');
}

// ── Mausrad: erst rollt der Text der Seite, dann wird geblaettert ──
{
    const x = neueWelt(wochen(10), { ruhig: true });
    x.B.oeffnen();
    const rad = (wo, y) => { const e = new x.w.WheelEvent('wheel', { deltaY: y, bubbles: true, cancelable: true }); wo.dispatchEvent(e); };
    const rolle = x.links().querySelector('.wd-rolle');
    Object.defineProperty(rolle, 'scrollHeight', { value: 2000 });
    rolle.scrollTop = 100;
    rad(rolle, -120);
    eq('langer Text: das Rad gehoert der Seite', x.I().wochen().join(), '8,9');
    await warte(340);
    rad(x.rechts(), -120);
    eq('sonst blaettert es', x.I().wochen().join(), '6,7');
}

// ── Viele Wochen, weite Wege, der Schnitt ──
{
    const x = neueWelt(wochen(160));
    x.B.oeffnen(); await x.ruht();
    x.D().an(false);
    ok(x.I().luft().length > 1 && x.I().luft().length <= 6, 'ein weiter Weg fliegt als Schwarm von hoechstens 6 Blaettern (' + x.I().luft().length + ')');
    ok(await x.ruht(), 'und kommt an');
    const s = x.d.getElementById('wbSchnitt'), proWoche = BREITE / 160;
    x.zeiger(s, 'pointerdown', 5);
    let meiste = 0;
    for (let i = 1; i < 160; i += 4) { x.zeiger(s, 'pointermove', (i + 0.5) * proWoche); meiste = Math.max(meiste, x.I().luft().length); if (i % 20 === 1) await warte(16); }
    ok(meiste > 0 && meiste <= 6, 'auch beim Durchfahren nie mehr als 6 (' + meiste + ')');
    ok(!x.d.getElementById('wbZettel').hidden, 'der Zettel sagt, welche Woche unter der Maus liegt');
    x.zeiger(s, 'pointermove', 80.5 * proWoche);
    x.zeiger(s, 'pointerup', 80.5 * proWoche);
    ok(await x.ruht(), 'nach dem Loslassen kommt es zur Ruhe');
    ok(x.I().wochen().includes(80) && x.d.querySelector('.wd-seite:not(.wd-mass)').parentNode.textContent.includes('Freitag 80'), 'auf der gewaehlten Woche, mit vollem Text');
    eq('kein Blatt bleibt liegen', x.d.querySelectorAll('.wd-blatt').length, 0);

    const taste = (key, wo = s) => wo.dispatchEvent(new x.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    taste('Home'); await x.ruht(); eq('Pos1: Deckblatt', x.I().aufschlag(), 0);
    taste('ArrowRight'); await x.ruht(); eq('Pfeil rechts', x.I().aufschlag(), 1);
    taste('End'); await x.ruht(); ok(x.I().wochen().includes(159), 'Ende: juengste Woche');
    taste('Enter', x.d.getElementById('wdHeft')); eq('Eingabe oeffnet sie', x.rufe.pop(), 'lesen r159');
}

// ── Lange Wochen, Luecken ──
{
    const alle = wochen(10);
    alle[8].dailyActivities = { monday: LANG };
    const x = neueWelt(alle.filter((_, i) => i !== 5), { ruhig: true });
    x.w.hfLuecken = () => [x.w.hfMontag(x.w.hfAusDatum(woche(5).dateFrom))];
    x.B.oeffnen();
    ok(x.links().querySelector('.wd-text').className.includes('rollt'), 'passt eine Woche auch eng nicht, rollt ihre Seite');
    ok(!/rollt|is-eng/.test(x.rechts().querySelector('.wd-text').className), 'die daneben bleibt normal');
    x.K.springe(5);
    const knopf = x.d.querySelector('.wd-seite:not(.wd-mass) .wb-schreiben');
    ok(!!knopf, 'eine fehlende Woche hat ihren Platz und bietet Schreiben an');
    knopf.click();
    eq('und legt genau diese an', x.rufe.pop(), 'neu ' + x.w.getWeekNumber(x.w.hfAusDatum(woche(5).dateFrom)) + '/2025');
}

// ── Reduzierte Bewegung, Fenstergroesse, Speichern, Schliessen ──
{
    const x = neueWelt(wochen(10), { ruhig: true });
    x.d.getElementById('knopf').focus();
    x.B.oeffnen();
    x.D().vor(-1);
    ok(x.I().ruht() && x.I().wochen().join() === '6,7', 'Bewegung reduziert: die Seite wechselt ohne Flug');

    x.links().querySelector('.wd-auf').focus();
    x.lage.einzeln = true; x.groesse();
    ok(!x.K.doppel() && x.d.querySelectorAll('.wb-seite').length === 10, 'schmales Fenster: aus zwei Seiten wird ein Blatt');
    ok(x.d.querySelectorAll('.wb-seite')[x.K.idx()].textContent.includes('Woche 7 Montag'), 'mit derselben Woche');
    eq('das PC-Heft ist dann leer', x.d.getElementById('wdHeft').textContent, '');
    ok(x.d.getElementById('wdHeft').hidden, 'das leere PC-Heft verdeckt die Handy-Seite nicht');
    eq('der Fokus liegt weiter im Dialog', x.d.activeElement.id, 'wbZu');
    const rad = new x.w.WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true });
    x.d.getElementById('wbSeiten').dispatchEvent(rad);
    ok(!rad.defaultPrevented, 'das PC-Heft faengt das Rollen im schmalen Fenster nicht mehr ab');
    x.d.getElementById('wbAuf').focus();
    x.lage.einzeln = false; x.groesse();
    ok(!x.d.getElementById('wdHeft').hidden, 'das PC-Heft ist wieder sichtbar');
    eq('beim Wechsel zum PC bleibt der Fokus im Dialog', x.d.activeElement.id, 'wbZu');
    ok(!!x.K.doppel() && x.I().wochen().join() === '6,7' && x.d.querySelectorAll('.wb-seite').length === 0, 'und wieder zurueck');
    eq('es gibt weiter nur ein Heft', x.d.querySelectorAll('.wd-heft').length, 1);

    x.w.eval('reports.find(r => r.id === "r7").dailyActivities.monday = "GEAENDERT";');
    x.B.auffrischen();
    ok(x.rechts().textContent.includes('GEAENDERT'), 'nach dem Speichern steht der neue Text auf derselben Seite');

    const el = x.d.getElementById('hfBuch');
    x.B.schliessen();
    ok(el.hidden && !x.links().textContent && !x.rechts().textContent, 'zu: die Seiten sind leer');
    eq('Fokus wieder auf dem Knopf', x.d.activeElement.id, 'knopf');
    x.B.oeffnen();
    eq('wieder auf: die juengsten Wochen', x.I().wochen().join(), '8,9');
}

console.log(fehler ? fehler + ' FEHLER' : 'alles gruen');
process.exit(fehler ? 1 : 0);
