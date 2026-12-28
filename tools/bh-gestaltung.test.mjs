#!/usr/bin/env node
/**
 * "Gestalten" auf /berichtsheft/ (bh-gestaltung.js, bh-gestaltung-ui.js, gestaltung.css).
 *
 * Haelt vor allem drei Zusagen:
 *  - Ohne Auswahl ist die Seite exakt die alte (kein Attribut, kein Speicher, kein Umzug im DOM).
 *  - Jeder Regler hat eine Wirkung: zu jedem Wert gibt es eine CSS-Regel oder einen Leser im Code.
 *  - Kaputte Speicherstaende kosten die Gestaltung, nie die Seite.
 *
 *   node tools/bh-gestaltung.test.mjs
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');
const KERN = lies('Assets/js/berichtsheft/bh-gestaltung.js');
const UI = lies('Assets/js/berichtsheft/bh-gestaltung-ui.js');
const CSS = lies('Assets/css/berichtsheft/gestaltung.css');
const SEITE = lies('pages/berichtsheft/index.html');
const CHAT = lies('Assets/js/berichtsheft/ais-chat.js');
const LICHT = lies('Assets/js/berichtsheft/ais-licht.js');

let gut = 0, schlecht = 0;
const ok = (b, t) => { if (b) gut++; else { schlecht++; console.log('  FEHLER  ' + t); } };

// Echtes Markup der Seite, aber ohne ihre Skripte: nur die zwei Dateien hier laufen.
function seite({ speicher = null, breit = true, theme = null } = {}) {
    const html = SEITE.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '').replace(/<link\b[^>]*>/g, '');
    const dom = new JSDOM(html, { url: 'http://localhost/berichtsheft/', runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window;
    w.matchMedia = (q) => ({ matches: q.includes('min-width: 900px') ? breit : false, addEventListener() {} });
    w.scrollTo = () => {};
    if (speicher !== null) w.localStorage.setItem('bh_gestaltung_v1', speicher);
    if (theme) w.localStorage.setItem('berichtsheft_theme', theme);
    w.eval(KERN);
    w.BHGestaltung.ordnen();
    return w;
}
const mitUi = (o) => {
    const w = seite(o);
    w.gemessen = [];
    w.eval(`
        window.L = (de) => de;
        window.bhMess = (n) => { gemessen.push(n); };
        window.toggleTheme = () => { const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'light' ? 'dark' : 'light'; };
        window.AISChat = {
            leise: [],
            oeffnen(id, leise) { this.leise.push(leise); document.getElementById('aicView').hidden = false; },
            schliessen(leise) { this.leise.push(leise); document.getElementById('aicView').hidden = true; },
            wachen: 0,
            zurueckTaste() { this.wachen++; }
        };
        window.waechter = [];
        window.CloseWatcher = class { constructor() { this.an = true; waechter.push(this); } destroy() { this.an = false; } };
    `);
    w.HTMLElement.prototype.setPointerCapture = () => {};
    w.eval(UI);
    return w;
};
const reihenfolge = (w) => w.BHGestaltung.BLOECKE
    .map(b => [b.id, w.document.querySelector('.container ' + b.wo)])
    .sort((a, b) => (a[1].compareDocumentPosition(b[1]) & 4 ? -1 : 1)).map(x => x[0]).join();
const attribute = (w) => [...w.document.documentElement.attributes].filter(a => a.name.startsWith('data-g-')).map(a => a.name);

console.log('Vorgabe');
{
    const w = seite(), vorher = new JSDOM(SEITE.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '').replace(/<link\b[^>]*>/g, '')).window;
    ok(attribute(w).length === 0, 'ohne Auswahl kein data-g-Attribut am <html>');
    ok(w.localStorage.getItem('bh_gestaltung_v1') === null, 'ohne Auswahl nichts im Speicher');
    ok(w.document.querySelector('.container').innerHTML === vorher.document.querySelector('.container').innerHTML, 'ohne Auswahl bleibt das Markup unveraendert');
    ok(w.BHGestaltung.BLOECKE.every(b => w.document.querySelector('.container ' + b.wo)), 'jeder Block aus der Liste existiert in der Seite');
    ok(w.BHGestaltung.lookJetzt() === 'standard', 'die Vorgabe heisst Look "standard"');
}

console.log('Speicher');
{
    for (const roh of ['{kaputt', '[]', '"x"', '42', 'null', '{"schrift":"comic","tempo":"schnell","bloecke":"nein","licht":"ja","farbe":"red","gruss":7}']) {
        const w = seite({ speicher: roh });
        ok(w.BHGestaltung.istStandard() && attribute(w).length === 0, 'faellt auf die Vorgabe zurueck bei ' + roh.slice(0, 30));
    }
    const w = seite({ speicher: '{"papier":"nacht","lichtkraft":99,"farbe":"#AABBCC","fremd":1}' });
    ok(w.document.documentElement.getAttribute('data-g-papier') === 'nacht', 'gueltige Werte bleiben neben fremden stehen');
    ok(w.BHGestaltung.wert('lichtkraft') === w.BHGestaltung.ZAHL.lichtkraft[1], 'Zahlen werden auf den Bereich begrenzt');
    ok(w.document.documentElement.style.getPropertyValue('--primary-rgb') === '170,187,204', 'eigene Farbe setzt auch --primary-rgb');
    w.BHGestaltung.setzen('farbe', null);
    ok(w.document.documentElement.style.getPropertyValue('--primary') === '', 'ohne eigene Farbe ist --primary wieder frei');
    ok(w.localStorage.getItem('tg_pro_data') === null, 'die Farbe landet nie in tg_pro_data');
    w.BHGestaltung.setzen('papier', 'weiss');
    ok(!('papier' in JSON.parse(w.localStorage.getItem('bh_gestaltung_v1'))), 'die Vorgabe wird nicht gespeichert');
    w.BHGestaltung.zuruecksetzen();
    ok(w.localStorage.getItem('bh_gestaltung_v1') === null, 'Zuruecksetzen leert den Speicher');
    ok(seite({ theme: 'light' }).document.documentElement.getAttribute('data-theme') === 'light', 'helles Design gilt schon im Kopf der Seite');
}

console.log('Aufbau');
{
    const w = seite(), G = w.BHGestaltung, anfang = reihenfolge(w);
    ok(anfang === 'buehne,zahlen,freunde,jahr,wochen,beispiele,schatten,fakten', 'Vorgabe-Reihenfolge entspricht der Seite');
    G.setzen('bloecke', [{ id: 'wochen' }, { id: 'zahlen' }, { id: 'buehne' }, { id: 'jahr', an: false }]);
    ok(reihenfolge(w).split(',').filter(x => 'wochen,zahlen,buehne,jahr'.includes(x)).join() === 'wochen,zahlen,buehne,jahr', 'Bloecke ziehen im DOM um');
    ok(reihenfolge(w).split(',').length === 8, 'fehlende Bloecke kommen wieder dazu');
    ok(w.document.querySelector('.hf-kaestchen').parentNode.classList.contains('container'), 'Kennzahlen stehen allein, wenn sie nicht auf "Diese Woche" folgen');
    ok(w.document.querySelector('.hf-jahr').classList.contains('g-weg'), 'ausgeblendet heisst g-weg');
    G.setzen('bloecke', [{ id: 'wochen', an: false }]);
    ok(!w.document.querySelector('.hf-wochen').classList.contains('g-weg'), 'die Wochenliste laesst sich nicht ausblenden');
    G.zuruecksetzen();
    ok(reihenfolge(w) === anfang, 'Zuruecksetzen stellt die Reihenfolge wieder her');
    ok(!!w.document.querySelector('.hf-links > .hf-kaestchen'), '... und die Kennzahlen stehen wieder in der Buehne');
    ok(!w.document.querySelector('.g-weg, .g-halb, .g-raster'), '... ohne Reste');
    const drei = ['jahr', 'wochen', 'fakten'].map(id => ({ id, an: true, halb: true }));
    ok([...G.halbePaare(drei)].join() === 'jahr,wochen', 'ein halber Block ohne Partner bekommt die ganze Breite');
}

console.log('Looks');
{
    const w = seite(), G = w.BHGestaltung;
    for (const l of G.LOOKS) { G.look(l); ok(G.lookJetzt() === l, 'Look "' + l + '" erkennt sich selbst'); }
    G.look('fokus');
    G.look('standard');
    ok(G.istStandard(), 'nach "fokus" bringt "standard" alle Bloecke zurueck');
    G.setzenAlle({ gruss: 'Servus', groesse: 'gross', farbe: '#112233' });
    G.look('akte');
    ok(G.wert('gruss') === 'Servus' && G.wert('groesse') === 'gross' && G.wert('farbe') === '#112233', 'ein Look laesst Begruessung, Groesse und Farbe in Ruhe');
    G.zuruecksetzen();
    G.setzen('bloecke', [{ id: 'wochen' }]);
    const eigen = reihenfolge(w);
    G.look('schulheft');
    ok(reihenfolge(w) === eigen, 'ein selbst gebauter Aufbau uebersteht den Look-Wechsel');
}

console.log('Jeder Regler wirkt');
{
    const w = seite(), G = w.BHGestaltung;
    let geprueft = 0;
    for (const k in G.AUSWAHL) for (const v of G.AUSWAHL[k].slice(1)) { geprueft++; ok(CSS.includes(`[data-g-${k}="${v}"]`), `CSS-Regel fuer ${k}=${v}`); }
    for (const k of ['untertitel', 'beispiele', 'stil', 'vorwissen']) { geprueft++; ok(CSS.includes(`[data-g-ohne~="${k}"]`), 'CSS-Regel fuer Schalter ' + k); }
    ok(geprueft > 30, 'es gibt ueberhaupt Werte zu pruefen (' + geprueft + ')');
    for (const k of ['licht', 'lichtkraft', 'tempo']) ok(LICHT.includes(`wert('${k}')`), 'das Licht liest ' + k);
    ok(CHAT.includes("BHGestaltung.wert('gruss')") && CHAT.includes("'<h3 class=\"aic-leer-t\">' + esc(titel)"), 'die Begruessung kommt nur maskiert in den Chat');
    for (const k in G.AUSWAHL) for (const v of G.AUSWAHL[k]) ok(new RegExp(`k: '${k}'[\\s\\S]{0,900}?o\\('${v}'`).test(UI), `im Blatt waehlbar: ${k}=${v}`);
}

console.log('Einbindung');
{
    const kopf = SEITE.slice(0, SEITE.indexOf('</head>'));
    ok(kopf.indexOf('/gestaltung.css') > kopf.indexOf('/schreibtisch.css'), 'gestaltung.css steht hinter schreibtisch.css');
    ok(/<script src="\/Assets\/js\/berichtsheft\/bh-gestaltung\.js[^>]*><\/script>/.test(kopf) && !/bh-gestaltung\.js[^>]*(defer|async)/.test(kopf), 'der Kern laeuft synchron im Kopf');
    ok(SEITE.includes("BHGestaltung.wert('farbe')) return;"), 'der App-Farbabgleich laesst die eigene Farbe stehen');
    ok((SEITE.match(/BHGestalten\.auf\(/g) || []).length === 2, 'zwei Einstiege in der Seite (Kopf der Seite, Kopf des Chats)');
    for (const id of ['i-brush', 'i-eye-off', 'i-grip', 'i-undo', 'i-spalten', 'i-eye', 'i-x', 'i-plus']) ok(SEITE.includes(`id="${id}"`), 'Symbol ' + id + ' ist da');
}

console.log('Das Blatt');
{
    const w = mitUi(), d = w.document, G = w.BHGestaltung, $ = (s) => d.querySelector(s);
    const klick = (e) => e.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const taste = (e, key) => e.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    ok(!$('.gb'), 'vor dem ersten Oeffnen steht nichts in der Seite');
    w.BHGestalten.auf('seite');
    ok(!$('.gb').hidden && d.documentElement.classList.contains('g-offen'), 'oeffnet und macht der Seite Platz');
    ok(d.querySelectorAll('.gb-teil').length === 8 && !$('.gb-teil[data-id="wochen"] .gb-auge'), 'Plan zeigt acht Teile, die Wochen ohne Auge');

    const griff = $('.gb-teil[data-id="jahr"] .gb-griff');
    taste(griff, 'ArrowUp'); taste(griff, 'ArrowUp'); taste(griff, 'ArrowUp');
    ok(G.wert('bloecke')[0].id === 'jahr', 'Pfeiltasten verschieben einen Teil');
    ok($('.gb-ansage').textContent.includes('Platz 1 von 8'), '... und sagen den Platz an');
    klick($('.gb-teil[data-id="fakten"] .gb-auge'));
    ok(G.wert('bloecke').find(b => b.id === 'fakten').an === false, 'das Auge blendet aus');
    klick($('.gb-teil[data-id="jahr"] .gb-halb'));
    ok([...G.halbePaare(G.wert('bloecke'))].join() === 'jahr,buehne', 'zwei Teile stehen nebeneinander');
    klick($('.gb-teil[data-id="buehne"] .gb-auge'));
    ok(!G.wert('bloecke').some(b => b.halb), 'faellt ein Partner weg, ist kein halber Teil uebrig');
    for (let i = 0; i < 6; i++) klick($('#gbUndo'));
    ok(G.istStandard() && $('#gbUndo').disabled, 'Rueckgaengig fuehrt Schritt fuer Schritt zum Anfang');

    klick($('#gbR-stil'));
    klick($('.gb-opt[data-v="kariert"]'));
    ok(G.wert('lineatur') === 'kariert' && $('.gb-opt[data-v="kariert"]').getAttribute('aria-checked') === 'true', 'eine Auswahl gilt sofort');
    klick($('.gb-opt[data-v="light"]'));
    ok(d.documentElement.dataset.theme === 'light', 'hell laesst sich hier umstellen');
    klick($('#gbUndo'));
    ok(d.documentElement.dataset.theme !== 'light' && G.wert('lineatur') === 'kariert', '... und einzeln zuruecknehmen');
    klick($('.gb-opt[data-v="light"]'));
    klick($('.gb-look[data-look="nacht"]'));
    ok(d.documentElement.dataset.theme === 'dark', '"Nachtschicht" ist dunkel');

    klick($('#gbAlles'));
    klick($('#gbR-assistent'));
    ok(!$('#aicView').hidden && w.AISChat.leise.every(x => x === true), 'der Assistent liegt nur zur Ansicht dahinter (leise)');
    const f = $('.gb-regler input'), vorher = G.stand();
    for (const v of ['1.1', '1.3', '1.5']) { f.value = v; f.dispatchEvent(new w.Event('input', { bubbles: true })); }
    f.dispatchEvent(new w.Event('change', { bubbles: true }));
    ok(G.wert('lichtkraft') === 1.5, 'der Schieber wirkt beim Ziehen');
    klick($('#gbUndo'));
    ok(JSON.stringify(G.stand()) === JSON.stringify(vorher), 'ein Zug am Schieber ist EIN Schritt');
    const g = $('.gb-feld');
    ok(g.maxLength === G.GRUSS_MAX, 'die Begruessung ist begrenzt');

    let chatEscape = 0;
    d.addEventListener('keydown', (e) => { if (e.key === 'Escape') chatEscape++; });
    taste(g, 'n');
    taste(g, 'Escape');
    ok(!d.documentElement.classList.contains('g-offen') && chatEscape === 0, 'Escape schliesst zuerst das Blatt, nicht den Chat');
    ok($('#aicView').hidden, 'danach steht die Seite wieder wie vorher');
    ok(w.gemessen.length > 0 && w.gemessen.length === new Set(w.gemessen).size, 'jede Messung hoechstens einmal');
    ok(w.gemessen.every(n => /^gestalten_[a-z_]+$/.test(n)), 'gemessen wird nur der Name des Reglers');
}
{
    const w = mitUi({ breit: false });
    w.BHGestalten.auf('seite');
    ok(![...w.document.querySelectorAll('.gb-t')].some(t => t.textContent === 'Breite der Seite'), 'am Handy fehlt, was dort nichts bewirkt');
    ok([...w.document.querySelectorAll('.gb-halb')].every(b => b.hidden), '... auch das Nebeneinander');
}

// Umbau vom 22.12.2026, im Emulator mit dem Finger gefunden: 201 von 384 px Bedienflaeche, die Seite sprang beim
// Verschieben an den ALTEN Platz, und die Zurueck-Taste verliess das Berichtsheft.
console.log('Am Handy');
{
    const w = mitUi({ breit: false }), d = w.document, $ = (s) => d.querySelector(s);
    d.getElementById('aicView').hidden = false;      // der Chat war offen
    w.BHGestalten.auf('seite');
    ok($('.gb-mitte .gb-looks') && $('.gb-mitte .gb-reiter') && $('.gb-mitte .gb-fuss') && !$('.gb-mitte .gb-kopf'), 'unter dem Kopf rollt alles gemeinsam');
    ok(w.waechter.length === 1 && w.waechter[0].an, 'das Blatt faengt die Zurueck-Taste ab');
    w.waechter[0].onclose();
    ok(!d.documentElement.classList.contains('g-offen'), 'Zurueck schliesst das Blatt, nicht die Seite');
    ok(w.AISChat.wachen === 1 && !$('#aicView').hidden, 'der Chat steht wieder da und faengt das naechste Zurueck');
    w.BHGestalten.auf('seite');
    const e = new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    $('.gb').dispatchEvent(e);
    ok(e.defaultPrevented && !w.waechter[1].an, 'Escape: preventDefault, sonst schloesse der Waechter des Chats gleich mit');
}
{
    const w = mitUi({ breit: true });
    w.BHGestalten.auf('seite');
    ok(w.waechter.length === 0, 'Gegenprobe: am PC kein Waechter');
}
{
    const w = mitUi({ breit: false }), d = w.document, G = w.BHGestaltung, rollt = [];
    // jsdom hat kein Layout: jeder Block ist hier 1000 px hoch und liegt dort, wo er in der Seite steht.
    const lage = (el) => { const i = G.BLOECKE.map(b => d.querySelector('.container ' + b.wo)).sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)).indexOf(el); return i < 0 ? 0 : i * 1000 + (gleitet ? 1000 : 0); };
    // Waehrend der Bewegung misst der Browser noch den alten Platz.
    let gleitet = false;
    w.Element.prototype.animate = function () { gleitet = true; return { finished: Promise.resolve(), cancel() {} }; };
    w.Element.prototype.getClientRects = () => [1];
    w.Element.prototype.getBoundingClientRect = function () { const t = lage(this); return { top: t, bottom: t + 1000, left: 0, right: 0, width: 300, height: 1000 }; };
    w.scrollTo = (o) => rollt.push(o.top);
    w.BHGestalten.auf('seite');
    rollt.length = 0; gleitet = false;
    const letzter = G.wert('bloecke').at(-1).id, griff = () => d.querySelector('.gb-teil[data-id="' + letzter + '"] .gb-griff');
    for (let i = 0; i < 7; i++, gleitet = false) griff().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    ok(G.wert('bloecke')[0].id === letzter, 'der letzte Teil ist oben');
    ok(rollt.join() === '5980,4980,3980,2980,1980,980', 'die Seite geht mit an den NEUEN Platz, nicht an den alten: ' + rollt.join());
    const unten = G.wert('bloecke').at(-1).id;
    d.querySelector('.gb-teil[data-id="' + unten + '"] .gb-auge').click();
    gleitet = false; rollt.length = 0;
    d.querySelector('#gbUndo').click();
    ok(rollt.join() === '6980', 'Rueckgaengig zeigt den Teil, um den es geht: ' + rollt.join());
    d.querySelector('#gbUndo').click();
    ok(gleitet, 'Gegenprobe: es wird ueberhaupt bewegt');
}
{
    const lauf = CHAT.slice(CHAT.indexOf('function eineStufeZurueck'), CHAT.indexOf('function schliessen(leise)'));
    const f = (stand, grob = true) => {
        const spur = [], el = { aicModellMenue: { hidden: !stand.menue }, aicModell: { focus() {} }, aiStudioPanel: { classList: { contains: () => !!stand.studio } } };
        const W = [];
        const win = { CloseWatcher: class { constructor() { W.push(this); } destroy() {} }, matchMedia: () => ({ matches: grob }) };
        const api = new Function('$', 'modellMenue', 'vorwissenOffen', 'vorwissenZu', 'gelerntOffen', 'gelerntZu', 'AIStudio', 'schliessen', 'window', 'CloseWatcher', 'matchMedia',
            'let offen = true;' + lauf + ';return { eineStufeZurueck, zurueckTaste };')(
            id => el[id], () => spur.push('menue'), () => !!stand.vw, () => spur.push('vw'), () => !!stand.lp, () => spur.push('lp'),
            { close: () => spur.push('studio') }, () => spur.push('chat'), win, win.CloseWatcher, win.matchMedia);
        return { spur, W, ...api };
    };
    const folge = [[{ menue: 1, vw: 1 }, 'menue'], [{ vw: 1, lp: 1 }, 'vw'], [{ lp: 1, studio: 1 }, 'lp'], [{ studio: 1 }, 'studio'], [{}, 'chat']];
    ok(folge.every(([s, soll]) => { const x = f(s); x.eineStufeZurueck(); return x.spur.join() === soll; }), 'Zurueck im Chat schliesst immer nur die oberste Ebene');
    const a = f({ vw: 1 }); a.zurueckTaste(); a.zurueckTaste();
    ok(a.W.length === 1, 'nie zwei Waechter zugleich');
    a.W[0].onclose();
    ok(a.spur.join() === 'vw' && a.W.length === 2, 'nach dem Vorwissen faengt der Chat das naechste Zurueck');
    const pc = f({}, false); pc.zurueckTaste();
    ok(pc.W.length === 0, 'Gegenprobe: mit Maus kein Waechter');
}

console.log('Der Nachweis bleibt gleich');
{
    const pdf = ['bh-pdf-export.js', 'bh-pdf-modal.js', 'ihk-formulare.js'].map(n => lies('Assets/js/berichtsheft/' + n)).join('');
    ok(pdf.length > 1000, 'es gibt PDF-Code zu pruefen');
    ok(!pdf.includes('BHGestaltung') && !pdf.includes('bh_gestaltung'), 'das PDF liest die Gestaltung nicht');
    ok(CSS.includes('.hf-blatt') && !CSS.includes('.pdf'), 'gestaltung.css fasst nichts vom PDF an');
}

console.log(`\n${gut} bestanden, ${schlecht} fehlgeschlagen`);
process.exit(schlecht ? 1 : 0);
