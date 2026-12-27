// „Alle Wochen" am Handy (Assets/js/berichtsheft/bh-wochenbuch.js): welche Wochen es gibt, was auf
// dem Blatt steht, wohin der Daumen fuehrt. Das aufgeschlagene Heft am PC prueft doppelseite.test.mjs.
// Lauf: node tools/wochenbuch.test.mjs
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { funktion } from './berichtsheft-laden.mjs';

let fehler = 0;
const ok = (b, msg) => { console.log((b ? '  ok   ' : '  FAIL ') + msg); if (!b) fehler++; };
const eq = (msg, ist, soll) => ok(ist === soll, msg + (ist === soll ? '' : ' (ist ' + JSON.stringify(ist) + ', soll ' + JSON.stringify(soll) + ')'));
const lies = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const woche = (n, o = {}) => ({ id: 'r' + n, mode: 'daily', dateFrom: ymd(new Date(2025, 11, 1 + 7 * n)), status: 'complete', dailyActivities: { monday: '• Woche ' + n }, ...o });

function neueWelt(reports, { handy = true, breite = 384 } = {}) {
    const dom = new JSDOM('<!doctype html><html><body><button id="knopf">Alle Wochen</button><div id="viewModal"><button id="vmZu">zu</button></div><div id="reportModal"><button>zu</button></div></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window;
    const rufe = [];
    w.matchMedia = (q) => ({ matches: handy && /max-width: 900px/.test(q) });
    w.L = (de) => de;
    w.escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    w.bhTextHtml = (t) => String(t).split('\n').map(z => '<div class="bt-z">' + w.escapeHtml(z) + '</div>').join('');
    w.bhStunden = String;
    w.bhAusbildungsZeitraum = () => ({ beginn: null, ende: null });
    w.hfUnterschriften = () => '<div class="hf-unterschrift"></div>';
    w.hfStempel = (r) => r && r.status === 'signed' ? '<span class="hf-stempel">x</span>' : '';
    w.hfVorschau = (r) => (r.dailyActivities || {}).monday || '';
    w.hfPdfCfg = () => ({ name: 'Mira' });
    w.bhApprovalBadge = () => '<span>Freigabe veraltet</span>';
    w.viewReport = (id) => rufe.push('lesen ' + id);
    w.neueWoche = (kw, jahr) => rufe.push('neu ' + kw + '/' + jahr);
    w.eval('var DAYS = ' + JSON.stringify(['monday', 'tuesday', 'wednesday', 'thursday', 'friday'].map(key => ({ key }))) + ', WOCHENENDE = [{ key: "saturday" }, { key: "sunday" }];');
    w.eval('var reports = ' + JSON.stringify(reports) + ';');
    // Die echten Datumshelfer: an ihnen haengt, welche Woche fehlt
    for (const n of ['hfMontag', 'hfYMD', 'hfLuecken', 'hfZeitraumText', 'hfRotstift', 'reportCalendarYear', 'openWeek']) w.eval(funktion('bh-uebersicht.js', n));
    for (const n of ['getWeekNumber', 'isoWeekYear']) w.eval(funktion('bh-bericht.js', n));
    w.eval(lies('Assets/js/berichtsheft/bh-uebersicht.js').split('\n').find(z => z.startsWith('function hfAusDatum(')));
    // Ohne Layout in jsdom: Breite von Hand, scrollTo setzt scrollLeft
    Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return breite; } });
    Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get() { return 56; } });
    w.HTMLElement.prototype.scrollTo = function (o) { this.scrollLeft = o.left; };
    w.HTMLCanvasElement.prototype.getContext = () => ({ setTransform() {}, clearRect() {}, fillRect() {} });
    w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0 });
    w.eval(lies('Assets/js/berichtsheft/bh-doppelseite.js'));
    w.eval(lies('Assets/js/berichtsheft/bh-wochenbuch.js'));
    return { w, d: w.document, rufe, B: w.BHWochenbuch, K: w.BHWochenbuch._intern };
}
const vorn = (x) => x.d.querySelectorAll('.wb-seite')[x.K.idx()];

// ── Weiche ──
{
    const pc = neueWelt([woche(0)], { handy: false, breite: 1440 });
    pc.B.oeffnen();
    ok(!!pc.K.doppel() && !!pc.d.getElementById('wdHeft') && !pc.d.querySelector('.wb-seite'), 'am PC liegt das Heft aufgeschlagen');
    const h = neueWelt([woche(0)]);
    h.B.oeffnen();
    ok(!h.K.doppel() && !h.d.getElementById('wdHeft') && !!vorn(h).querySelector('.wb-blatt'), 'am Handy liegt ein Blatt');
    const ohne = neueWelt([woche(0)], { handy: false });
    delete ohne.w.BHDoppelseite;
    ohne.B.oeffnen();
    ok(!ohne.K.doppel() && !!vorn(ohne).querySelector('.wb-blatt'), 'fehlt das PC-Skript, kommt das Blatt statt nichts');
    const leer = neueWelt([]);
    leer.B.oeffnen();
    ok(!leer.d.getElementById('hfBuch'), 'ohne Berichte passiert nichts');
    const seite = lies('pages/berichtsheft/index.html');
    ok(seite.includes('onclick="BHWochenbuch.oeffnen()"') && seite.includes('bh-doppelseite.js') && seite.includes('doppelseite.css') && !seite.includes('bh-wochenschau'), 'die Seite laedt beide Fassungen, der Knopf ruft sie auf');
}

// ── Welche Wochen, welcher Zustand ──
{
    // KW 1/2026 beginnt am 29.12.2025. Woche 2 und 3 fehlen, Woche 5 gibt es doppelt, einer ohne Datum.
    const x = neueWelt([woche(0), woche(1), woche(4), woche(5), woche(5, { id: 'r5b' }), { id: 'ohne', status: 'complete' }]);
    x.B.oeffnen();
    const s = x.K.seiten();
    const bis5 = s.filter(e => ymd(e.mo) <= '2026-01-05');
    eq('fehlende Wochen liegen an ihrem Platz', bis5.map(e => ymd(e.mo) + (e.r ? '' : ' fehlt')).join(', '), '2025-12-01, 2025-12-08, 2025-12-15 fehlt, 2025-12-22 fehlt, 2025-12-29, 2026-01-05, 2026-01-05');
    ok(s.every((e, i) => !i || s[i - 1].mo <= e.mo), 'aelteste zuerst');
    ok(!s.some(e => e.r && e.r.id === 'ohne'), 'ein Bericht ohne Datum hat keinen Platz im Heft');
    eq('offen liegt die juengste GESCHRIEBENE Woche', s[x.K.idx()].r.id, 'r5b');

    x.K.springe(3);
    ok(/Woche schreiben/.test(vorn(x).textContent), 'fehlende Woche bietet Schreiben an');
    vorn(x).querySelector('[data-wb="auf"]').click();
    eq('und legt genau diese Woche an', x.rufe.pop(), 'neu 52/2025');
    // Die Jahresuebersicht: KW 1/2025 ist leer, der Bericht vom 29.12.2025 gehoert zu KW 1/2026
    x.w.eval('reports.forEach(r => { if (r.dateFrom) r.week = getWeekNumber(hfAusDatum(r.dateFrom)); }); reports = reports.filter(r => r.dateFrom);');
    x.w.openWeek(1, 2025);
    eq('KW 1/2025 oeffnet nicht den Bericht aus KW 1/2026', x.rufe.pop(), 'neu 1/2025');
    x.w.openWeek(1, 2026);
    eq('KW 1/2026 findet ihn', x.rufe.pop(), 'lesen r4');
    x.K.springe(4);
    x.d.getElementById('wbAuf').click();
    eq('Oeffnen liest den Bericht, der vorn liegt', x.rufe.pop(), 'lesen r4');
    ok(/KW 1, .*2026/.test(x.d.getElementById('wbSchnitt').getAttribute('aria-valuetext')), 'Jahreswechsel: Woche ab 29.12.2025 heisst KW 1 mit 2026');

    const z = x.K.zustand;
    eq('zurueckgegeben schlaegt unterschrieben', z({ status: 'signed', approval: { state: 'rejected' } }), 'rueck');
    eq('veraltete Freigabe ist kein Stempel', z({ status: 'complete', approval: { state: 'approved', stale: true } }), 'warnung');
    eq('Freigabe mit falscher Signatur auch nicht', z({ status: 'complete', approval: { state: 'approved', sigStatus: 'ungueltig' } }), 'warnung');
    eq('gueltige Freigabe = Stempel', z({ status: 'complete', approval: { state: 'approved' } }), 'stempel');
    eq('fertig ohne Unterschrift', z({ status: 'complete' }), 'haken');
    eq('Entwurf', z({ status: 'incomplete' }), 'entwurf');
}

// ── Was auf dem Blatt steht: alles, was in der Woche steht ──
{
    const boese = '<img src=x onerror="window.__x=1">';
    const notiz = 'Bitte genauer: ' + 'sehr lange Anmerkung '.repeat(8) + 'ENDE';
    const x = neueWelt([woche(0, {
        department: boese, dailyActivities: { monday: 'MONTAG ' + boese, friday: 'FREITAG', saturday: 'SAMSTAG' }, dailySchool: { wednesday: true },
        school: 'SCHULTEXT', instruction: 'UNTERWEISUNG', approval: { state: 'rejected', by: boese, note: notiz }
    }), woche(1, { mode: 'weekly', dailyActivities: null, activities: 'WOCHENTEXT' }), woche(2, { status: 'incomplete', dailyActivities: {} })]);
    x.B.oeffnen();
    x.K.springe(0);
    const t = vorn(x).textContent;
    for (const wort of ['MONTAG', 'FREITAG', 'SAMSTAG', 'Berufsschule', 'SCHULTEXT', 'Unterweisungen und Schulungen', 'UNTERWEISUNG', 'ENDE']) ok(t.includes(wort), 'auf dem Blatt steht: ' + wort);
    ok(!x.d.querySelector('#hfBuch img'), 'Nutzertext bleibt Text');
    ok(t.includes('<img src=x'), 'und ist als Text zu lesen');
    x.K.springe(1);
    ok(vorn(x).textContent.includes('WOCHENTEXT'), 'Wochenmodus zeigt den Wochentext');
    x.K.springe(2);
    ok(/steht noch nichts/.test(vorn(x).textContent), 'leerer Entwurf sagt, dass nichts drinsteht');
}

// ── Viele Wochen: nur wenige Blaetter haben Inhalt ──
{
    const x = neueWelt(Array.from({ length: 160 }, (_, i) => woche(i)));
    x.B.oeffnen();
    const voll = () => x.d.querySelectorAll('.wb-blatt').length, fern = () => [...x.d.querySelectorAll('.wb-seite')].filter(e => e.childElementCount && Math.abs([...e.parentNode.children].indexOf(e) - x.K.idx()) > 2).length;
    for (const i of [0, 80, 81, 82, 83, 12, 159]) {
        x.K.springe(i);
        if (voll() < 2 || voll() > 5 || fern()) ok(false, 'Woche ' + i + ': ' + voll() + ' Blaetter, ' + fern() + ' weit weg');
    }
    ok(voll() >= 2, 'bei 160 Wochen liegen hoechstens 5 Blaetter im Dokument (jetzt ' + voll() + ')');
    ok([...x.d.querySelectorAll('.wb-seite.ist-da')].filter(e => !e.inert).length === 1, 'nur das vordere Blatt ist bedienbar');

    // Daumen: 160 Wochen auf 384 px, 2.4 px je Woche
    const b = x.d.getElementById('wbSchnitt');
    const p = (art, px) => { const e = new x.w.Event(art, { bubbles: true }); Object.assign(e, { pointerId: 1, clientX: px }); b.dispatchEvent(e); };
    b.setPointerCapture = () => {};
    p('pointerdown', 5); p('pointermove', 200);
    await tick(60);
    const kino = x.d.getElementById('wbKino');
    ok(!kino.hidden, 'unter dem Daumen blaettert das Daumenkino');
    eq('und zeigt die Woche unter dem Finger', kino.querySelector('.wb-kino-text').textContent, '• Woche 83');
    ok(x.K.idx() !== 83, 'der volle Text kommt erst beim Loslassen');
    p('pointerup', 200);
    ok(kino.hidden && x.K.idx() === 83 && vorn(x).textContent.includes('Woche 83'), 'Loslassen legt genau diese Woche vorn hin');
    p('pointerdown', -50); p('pointerup', -50);
    eq('links hinaus = erste Woche', x.K.idx(), 0);
    p('pointerdown', 9999); p('pointerup', 9999);
    eq('rechts hinaus = letzte Woche', x.K.idx(), 159);

    const taste = (key) => b.dispatchEvent(new x.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    taste('Home'); eq('Pos1', x.K.idx(), 0);
    taste('ArrowLeft'); eq('vor der ersten ist Schluss', x.K.idx(), 0);
    taste('ArrowRight'); eq('Pfeil rechts', x.K.idx(), 1);
}

// ── Bearbeiten und zurueck, Schliessen ──
{
    const x = neueWelt([woche(0), woche(1), woche(2)]);
    x.d.getElementById('knopf').focus();
    x.B.oeffnen();
    x.K.springe(1);
    const el = x.d.getElementById('hfBuch'), vm = x.d.getElementById('viewModal');
    vm.classList.add('active');
    await tick(20);
    ok(el.inert === true && vm.contains(x.d.activeElement), 'unter dem Lesefenster ist das Heft gesperrt, der Fokus liegt im Fenster');
    x.w.eval('reports[1].dailyActivities.monday = "GEAENDERT"; reports.unshift({ id: "neu", mode: "daily", dateFrom: "2025-11-24", status: "complete", dailyActivities: { monday: "davor" } });');
    x.B.auffrischen();
    ok(vorn(x).textContent.includes('GEAENDERT'), 'nach dem Speichern liegt dieselbe Woche vorn, mit neuem Text');
    vm.classList.remove('active');
    await tick(20);
    ok(!el.inert && x.d.activeElement.id === 'wbAuf', 'danach geht es im Heft weiter');
    x.w.eval('reports = reports.filter(r => r.id !== "r1");');
    x.B.auffrischen();
    ok(!x.K.seiten()[x.K.idx()].r && ymd(x.K.seiten()[x.K.idx()].mo) === '2025-12-08', 'geloeschte Woche: an ihrer Stelle liegt die Luecke');
    x.w.eval('reports = [];');
    x.B.auffrischen();
    ok(el.hidden && !x.d.body.classList.contains('hf-schau-offen'), 'letzte Woche geloescht: das Heft geht zu');
    ok(x.d.activeElement.id === 'knopf', 'Fokus wieder auf dem Knopf');
    // Die laufende Woche: eine aeltere haette bis heute lauter Luecken hinter sich
    x.w.eval('reports = [' + JSON.stringify(woche(0, { dateFrom: ymd(new Date()) })) + '];');
    x.B.oeffnen();
    ok(!el.hidden && !el.inert && x.d.querySelectorAll('.wb-blatt').length === 1, 'laesst sich wieder oeffnen, auch mit einer einzigen Woche');
}

// ── Monate unter dem Schnitt: der letzte steht immer da ──
{
    const { K } = neueWelt([woche(0)]);
    let n = 0, schlecht = [];
    for (const wochen of [1, 2, 5, 30, 68, 120, 182]) for (const breite of [288, 340, 700]) {
        const step = Math.min(breite / wochen, 24), x0 = (breite - step * wochen) / 2;
        const mo = Array.from({ length: wochen }, (_, i) => new Date(2025, 8, 1 + 7 * i)), m = K.monatsMarken(mo, x0, step, breite), letzte = m[m.length - 1], d = mo[wochen - 1];
        if (letzte.text !== d.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '') && letzte.text !== String(d.getFullYear())) schlecht.push(wochen + '/' + breite + ': ' + letzte.text);
        if (m.some((e, i) => e.x < 0 || e.x > breite - 26 || (i && e.x < m[i - 1].x + 26))) schlecht.push(wochen + '/' + breite + ' ueberlappt');
        n++;
    }
    eq('letzter Monat steht da, nichts ueberlappt (' + n + ' Faelle)', schlecht.join(' | '), '');
    ok(n === 21, 'es wurde ueberhaupt geprueft');
}

console.log(fehler ? fehler + ' FEHLER' : 'alles gruen');
process.exit(fehler ? 1 : 0);
