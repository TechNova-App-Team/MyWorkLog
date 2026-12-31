#!/usr/bin/env node
// Der Dialog „Als PDF speichern“ auf /berichtsheft/: welche Wochen landen im PDF, wie oft das
// Deckblatt, und geht unterwegs Text verloren? Laeuft mit dem echten Markup, den echten Dateien und
// dem echten jsPDF; nur pdf.js (die Vorschau) fehlt hier absichtlich — Speichern muss trotzdem gehen.

import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

// Top-Level-Funktion einer Datei mit Einrueckung 0: endet an der ersten Zeile, die nur aus } besteht.
const funktion = (datei, name) => { const t = lies('Assets/js/berichtsheft/' + datei), a = t.indexOf('function ' + name + '('); return t.slice(a, t.indexOf('\n}\n', a) + 3); };
const lies = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
let fehler = 0;
const ok = (b, t) => { console.log((b ? '  ok  ' : ' FEHLT ') + t); if (!b) fehler++; };

const seite = lies('pages/berichtsheft/index.html');
const modal = new JSDOM(seite).window.document.getElementById('pdfModal');
ok(!!modal, 'das Dialog-Markup steht auf der Seite');

const dom = new JSDOM(`<!doctype html><html lang="de"><body>${modal.outerHTML}</body></html>`,
    { url: 'https://myworklog.de/berichtsheft/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.matchMedia = () => ({ matches: false, addEventListener() { } });
w.console.warn = () => { };     // „PDF-Vorschau: pdf.js fehlt“ ist hier gewollt
const kontext = dom.getInternalVMContext();
const lauf = (code, name) => vm.runInContext(code, kontext, { filename: name || 'test' });

lauf(lies('Assets/js/vendor/jspdf-2.5.1.umd.min.js'), 'jspdf');
lauf(`
var gespeichert = [], meldungen = [], reports = [];
var L = (de, en) => de;
var bhMess = () => {};
var escapeHtml = t => String(t == null ? '' : t);
var formatDate = d => String(d || '').split('-').reverse().join('.');
var showToast = t => meldungen.push(t);
var ladePdfjs = () => Promise.reject(new Error('pdf.js fehlt'));
(function () {
    const Echt = window.jspdf.jsPDF;
    window.jspdf = { jsPDF: function (...a) {
        const d = new Echt(...a), text = d.text.bind(d);
        d.schriften = new Set();
        d.text = (...x) => { d.schriften.add(d.getFont().fontName); return text(...x); };
        d.save = name => gespeichert.push({ name, seiten: d.getNumberOfPages(), inhalt: d.internal.pages.flat().join('\\n'), schriften: [...d.schriften] });
        return d;
    } };
})();`);
lauf([funktion('bh-uebersicht.js', 'hfAusDatum'), funktion('bh-uebersicht.js', 'reportCalendarYear'), funktion('bh-bericht.js', 'isoWeekYear'),
    funktion('bh-freigabe.js', 'bhIsLocked'), funktion('bh-freigabe.js', 'bhUnterschriftArt')].join('\n'));
for (const d of ['bh-text.js', 'ihk-formulare.js', 'bh-pdf-modal.js', 'bh-pdf-export.js']) lauf(lies('Assets/js/berichtsheft/' + d), d);

const zahl = (t, muster) => t.split(muster).length - 1;
const warte = ms => new Promise(r => setTimeout(r, ms));
const woche = (id, week, tag, mehr) => ({ id, week, year: 2, mode: 'weekly', status: 'complete', dateFrom: `2026-11-${tag}`, dateTo: `2026-11-${tag}`, department: 'IT', activities: 'Taetigkeit ' + id, ...mehr });
w.testdaten = [
    woche('c', 47, '16'), woche('a', 45, '02'), woche('b', 46, '09', { status: 'incomplete' }), woche('d', 48, '23', { status: 'signed' }),
];
lauf('reports = testdaten;');
const letzte = () => lauf('gespeichert[gespeichert.length - 1]');
const exportiere = async code => { const vorher = lauf('gespeichert.length'); lauf(code); for (let i = 0; i < 100 && lauf('gespeichert.length') === vorher; i++) await warte(20); return lauf('gespeichert.length') > vorher ? letzte() : null; };

console.log('Umfang');
let pdf = await exportiere(`openPDFModal(null, ['c', 'a', 'b']); executePDFExport()`);
ok(pdf && ['a', 'b', 'c'].every(x => pdf.inhalt.includes('Taetigkeit ' + x)) && !pdf.inhalt.includes('Taetigkeit d'), 'drei markierte Wochen: genau diese drei, auch der Entwurf');
ok(pdf && pdf.inhalt.indexOf('Taetigkeit a') < pdf.inhalt.indexOf('Taetigkeit b') && pdf.inhalt.indexOf('Taetigkeit b') < pdf.inhalt.indexOf('Taetigkeit c'), 'in der Reihenfolge der Wochen, nicht der Klicks');
ok(pdf && pdf.name === 'Ausbildungsnachweis_3_Wochen.pdf', 'der Dateiname nennt die Anzahl');
pdf = await exportiere(`openPDFModal(null); executePDFExport()`);
ok(pdf && ['a', 'c', 'd'].every(x => pdf.inhalt.includes('Taetigkeit ' + x)) && !pdf.inhalt.includes('Taetigkeit b'), 'ohne Auswahl: alle fertigen, kein Entwurf');
pdf = await exportiere(`openPDFModal('b'); executePDFExport()`);
ok(pdf && pdf.seiten === 1 && pdf.inhalt.includes('Taetigkeit b') && pdf.name === 'Ausbildungsnachweis_KW46_2026.pdf', 'eine Woche: eine Seite, eigener Name');
pdf = await exportiere(`openPDFModal(null); pdfBlaettern(1); executePDFExportWoche()`);
ok(pdf && pdf.inhalt.includes('Taetigkeit c') && !pdf.inhalt.includes('Taetigkeit a'), '„Nur KW x“ speichert die Woche, die gerade zu sehen ist');
lauf(`reports = []; openPDFModal(null)`);
ok(lauf(`pdfExportBtn.disabled && pdfDruckBtn.disabled`), 'ohne fertige Woche sind Speichern und Drucken gesperrt');
lauf('reports = testdaten;');

console.log('Deckblatt');
pdf = await exportiere(`openPDFModal(null); if (!pdfOptCover.classList.contains('on')) togglePDFOpt(pdfOptCover); executePDFExport()`);
ok(pdf && zahl(pdf.inhalt, 'Heft-Nr') === 1, 'einmal vorn, nicht vor jeder Woche');
ok(pdf && pdf.seiten === 4, 'drei Wochen plus Deckblatt = vier Seiten');
lauf('togglePDFOpt(pdfOptCover)');

console.log('Kein Text geht verloren');
w.testdaten = [woche('lang', 49, '30', {
    activities: Array.from({ length: 90 }, (_, i) => `Zeile${i + 1}.`).join('\n'),
    school: Array.from({ length: 70 }, (_, i) => `Schule${i + 1}.`).join('\n'),
})];
lauf('reports = testdaten;');
for (const stil of ['form', 'klassisch', 'klar', 'clean']) {
    pdf = await exportiere(`openPDFModal('lang'); selectPDFStyle('${stil}'); executePDFExport()`);
    const fehlend = [];
    for (let i = 1; i <= 90; i++) if (!pdf.inhalt.includes(`Zeile${i}.`)) fehlend.push('Zeile' + i);
    for (let i = 1; i <= 70; i++) if (!pdf.inhalt.includes(`Schule${i}.`)) fehlend.push('Schule' + i);
    ok(fehlend.length === 0, `${stil}: 90 Zeilen Betrieb und 70 Zeilen Schule sind alle da${fehlend.length ? ' — es fehlen ' + fehlend.length + ', ab ' + fehlend[0] : ''}`);
    if (stil === 'klassisch') ok(pdf.schriften.length === 1 && pdf.schriften[0] === 'times', 'klassisch: auch der Berichtstext steht in Times (' + pdf.schriften + ')');
}

console.log('Wochenende, Unterweisungen, Wochentext auf dem Tagesblatt');
w.testdaten = [
    { id: 'tage', week: 50, year: 2, mode: 'daily', status: 'complete', dateFrom: '2026-12-07', dateTo: '2026-12-13', instruction: 'Brandschutz.',
        dailyActivities: { monday: 'MontagsText.', tuesday: '', saturday: 'SamstagsText.', sunday: 'SonntagsText.' },
        dailySchool: { tuesday: true }, dailyHours: { monday: 8, saturday: 4, sunday: 3 } },
    { id: 'woche', week: 51, year: 2, mode: 'weekly', status: 'complete', dateFrom: '2026-12-14', dateTo: '2026-12-18',
        activities: 'WochenText.', instruction: 'Leiterschulung.', school: 'Subnetting.' },
];
lauf('reports = testdaten;');
for (const stil of ['form', 'klassisch', 'klar', 'clean']) {
    pdf = await exportiere(`openPDFModal('tage'); selectPDFStyle('${stil}'); executePDFExport()`);
    ok(['MontagsText.', 'SamstagsText.', 'SonntagsText.', 'Brandschutz.'].every(t => pdf.inhalt.includes(t)), stil + ': Samstag, Sonntag und Unterweisung sind drauf');
    ok(pdf.inhalt.includes('Dienstag') && pdf.inhalt.includes('Berufsschule'), stil + ': ein Schultag ohne Text steht als Berufsschule da');
}
const tagesblaetter = lauf(`Object.keys(IHK_FORMS).filter(f => IHK_FORMS[f].cadence === 'daily')`);
ok(tagesblaetter.length >= 3, 'es gibt Tages-Vordrucke zu pruefen (' + tagesblaetter.length + ')');
for (const f of tagesblaetter) {
    pdf = await exportiere(`openPDFModal(null); selectPDFStyle('form'); pdfKammer.value = 'andere'; fillFormularSelect('${f}'); executePDFExport()`);
    ok(['WochenText.', 'Leiterschulung.', 'Subnetting.', 'SonntagsText.', 'Brandschutz.'].every(t => pdf.inhalt.includes(t)), f + ': auch der Wochentext steht auf dem Tagesblatt');
}
w.testdaten = [
    { id: 'lang1', week: 50, year: 2, mode: 'daily', status: 'complete', dateFrom: '2026-12-07', dateTo: '2026-12-11', dailySchool: {}, dailyHours: {},
        dailyActivities: { monday: Array.from({ length: 22 }, (_, i) => '- Zeile' + (i + 1) + '.').join('\n'), friday: 'FreitagsText.' } },
    { id: 'lang2', week: 51, year: 2, mode: 'weekly', status: 'complete', dateFrom: '2026-12-14', dateTo: '2026-12-18',
        activities: Array.from({ length: 22 }, (_, i) => '- Zeile' + (i + 1) + '.').join('\n') },
];
for (const id of ['lang1', 'lang2']) {
    pdf = await exportiere(`reports = testdaten; openPDFModal('${id}'); selectPDFStyle('form'); pdfKammer.value = 'andere'; fillFormularSelect('dihk-t'); executePDFExport()`);
    ok(pdf.seiten === 1 && Array.from({ length: 22 }, (_, i) => 'Zeile' + (i + 1) + '.').every(z => pdf.inhalt.includes(z)), id + ': ein langer Text nutzt den Platz der leeren Tage, statt auf Blatt zwei zu rutschen');
}
ok(lauf('pdfFormNote.textContent').includes('Zeile „Woche“'), 'der Dialog sagt, wo der Wochentext landet');
lauf(`pdfKammer.value = 'dihk'; fillFormularSelect('dihk-w')`);

console.log('Gespeichert wird, was zu sehen war');
w.testdaten = [woche('x', 45, '02'), woche('y', 46, '09'), woche('z', 47, '16'), woche('entwurf', 48, '23', { status: 'incomplete' })];
lauf('reports = testdaten; window.BHB2B = null;');
pdf = await exportiere(`openPDFModal(null); selectPDFStyle('klar'); pdfAzubiName.value = 'Anna A'; executePDFExport(); pdfAzubiName.value = 'Eva E'; closePDFModal(); openPDFModal('entwurf');`);
ok(['x', 'y', 'z'].every(k => pdf.inhalt.includes('Taetigkeit ' + k)) && !pdf.inhalt.includes('Taetigkeit entwurf'), 'waehrend des Speicherns etwas anderes geoeffnet: die Wochen bleiben die alten');
ok(pdf.inhalt.includes('Anna A') && !pdf.inhalt.includes('Eva E'), 'und die Angaben auch');
await warte(50);
ok(!lauf('pdfExportBtn.disabled') && lauf('pdfExportText.textContent') === 'Herunterladen', 'der neu geoeffnete Dialog ist bedienbar');
w.testdaten = [woche('ihk_1_45', 45, '02', { dateFrom: '2025-11-03', activities: 'Jahr2025' }), woche('ihk_1_45', 45, '02', { activities: 'Jahr2026' })];
pdf = await exportiere(`reports = testdaten; openPDFModal(null); executePDFExportWoche()`);
ok(pdf.inhalt.includes('Jahr2025') && !pdf.inhalt.includes('Jahr2026'), 'gleiche KW, gleiche Kennung: „Nur KW“ nimmt die gezeigte Woche');
lauf(funktion('bh-uebersicht.js', 'ihkDoppelteIdsTrennen'));
ok(lauf('ihkDoppelteIdsTrennen(reports)') === true && lauf('new Set(reports.map(r => r.id)).size') === 2, 'doppelte Kennungen aus alten Importen werden getrennt');
ok(lauf('ihkDoppelteIdsTrennen(reports)') === false, 'und beim naechsten Laden nicht noch einmal');
w.testdaten = [woche('ihk_1_45', 45, '02', { dateFrom: '2025-11-03' }), woche('ihk_1_45', 45, '02', { approval: { state: 'approved' } })];
ok(lauf('ihkDoppelteIdsTrennen(testdaten); testdaten[1].id === "ihk_1_45" && testdaten[0].id !== "ihk_1_45"') === true, 'die freigegebene Woche behaelt ihre Kennung, daran haengt die Signatur');
w.testdaten = ['gueltig', 'ungueltig'].map(s => woche(s, 45, '02', { approval: { state: 'approved', by: 'Weber', sigStatus: s } }));
ok(lauf('!!ihkCtxAusBericht(testdaten[0], {}).approval && ihkCtxAusBericht(testdaten[1], {}).approval === null') === true, 'eine Freigabe mit ungueltiger Signatur kommt nicht aufs Blatt');

console.log('Neues Geraet mit Betriebskonto');
w.kontoZeile = (id, kw, tag, mehr) => ({ client_id: id, jahr: 2, kw, datum_von: '2026-11-' + tag, datum_bis: '2026-11-' + tag, status: 'signed', inhalt: { mode: 'weekly', activities: 'Konto ' + id }, ...mehr });
lauf(`var abfrage = { select: () => abfrage, eq: () => abfrage, in: () => abfrage, is: async () => ({ data: [kontoZeile('k1', 45, '02'), kontoZeile('k2', 46, '09'), kontoZeile('weg', 47, '16'), kontoZeile('alt', 48, '23')] }) };
window.BHB2B = { angemeldet: () => true, status: async () => ({ rolle: 'azubi' }), client: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) }, from: () => abfrage }),
    freigabenRunter: async () => ({ k1: { state: 'approved', name: 'Weber', pruefsumme: 'p' }, k2: { state: 'approved', name: 'Weber', pruefsumme: 'p' } }),
    berichtVeraendert: async r => r.id === 'k2', freigabePruefen: async () => null };
var loadTrash = () => [{ report: { id: 'weg' } }];`);
w.testdaten = [woche('hier', 48, '23', { status: 'incomplete' })];
lauf(`reports = testdaten; openPDFModal(null)`);
await warte(50);
ok(lauf('pdfUmfang().map(r => r.id).join()') === 'k1,k2', 'die Wochen aus dem Konto sind da; Geloeschtes und was es hier gibt, nicht');
ok(lauf('pdfModalSubtitle.textContent').includes('2 davon aus deinem Betriebskonto') && !lauf('pdfExportBtn.disabled'), 'und der Dialog sagt, woher sie kommen');
ok(lauf('!pdfUmfang()[0].approval.stale && pdfUmfang()[1].approval.stale && pdfUmfang()[0].status === "signed" && pdfUmfang()[1].status === "complete"') === true, 'nach der Freigabe geaendert: die Freigabe kommt nicht aufs Blatt');
pdf = await exportiere('executePDFExport()');
ok(pdf.seiten >= 2 && pdf.inhalt.includes('Konto k1') && pdf.inhalt.includes('Konto k2'), 'gespeichert werden dieselben Wochen');
w.testdaten = [woche('x', 45, '02')];
lauf('window.BHB2B = null; closePDFModal(); reports = testdaten');

console.log('Dialog');
lauf(`localStorage.setItem('pdf_personal_cfg', JSON.stringify({ name: 'A', betrieb: 'B', beginn: '01.09.2025' })); openPDFModal(null)`);
ok(lauf('pdfBeginn.value') === '2025-09-01', 'ein importierter Ausbildungsbeginn bleibt erhalten');
lauf(`closePDFModal(); document.body.style.overflow = 'hidden'; openPDFModal(null); closePDFModal()`);
ok(lauf('document.body.style.overflow') === 'hidden', 'liegt eine Ansicht darunter, bleibt deren Scrollsperre');
lauf(`document.body.style.overflow = ''; Element.prototype.getClientRects = function () { return this.closest('[hidden]') ? [] : [1]; }; openPDFModal(null)`);
lauf(`var tab = um => { const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: um, bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); return document.activeElement; }`);
ok(lauf(`document.querySelector('.pdf-zu').focus(); tab(false).dataset.style`) === 'form', 'Tab am Ende springt an den Anfang des Dialogs');
ok(lauf(`tab(true).className`) === 'pdf-zu', 'Umschalt+Tab am Anfang ans Ende');

console.log('Ohne Vorschau');
await warte(200);
ok(lauf(`pdfDocPreview.textContent`).includes('Herunterladen geht trotzdem'), 'laedt pdf.js nicht, sagt der Dialog das');

console.log('Drucken am PC');
w.testdaten = [woche('p1', 40, '02'), woche('p2', 41, '09')];
lauf(`closePDFModal(); reports = testdaten; URL.createObjectURL = () => 'about:blank'; URL.revokeObjectURL = () => {};
Object.defineProperty(navigator, 'pdfViewerEnabled', { value: true, configurable: true });
var rahmenDruck = zu => { let n = 0; const r = document.getElementById('pdfDruckRahmen');
    Object.defineProperty(r, 'contentWindow', { value: { focus() {}, print() { n++; } }, configurable: true }); if (zu) closePDFModal(); r.onload(); r.onload = null; return n; }`);
await lauf(`openPDFModal('p1'); pdfDrucken()`);
ok(lauf('rahmenDruck(false)') === 1, 'Gegenprobe: ungestört wird gedruckt');
await lauf(`openPDFModal('p1'); pdfDrucken()`);
ok(lauf('rahmenDruck(true)') === 0, 'Dialog zu, bevor das PDF geladen ist: kein Druck');

console.log('Drucken am Handy');
w.testdaten = [woche('d1', 40, '02'), woche('d2', 41, '09'), woche('d3', 44, '16')];
lauf(`closePDFModal(); reports = testdaten; var gedruckt = [], ladePdfjsVorher = ladePdfjs;
Object.defineProperty(navigator, 'pdfViewerEnabled', { value: false, configurable: true });
HTMLCanvasElement.prototype.getContext = () => ({}); HTMLCanvasElement.prototype.toBlob = f => f({});
URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {}; HTMLImageElement.prototype.decode = () => new Promise(r => setTimeout(r, 20));
ladePdfjs = async () => ({ getDocument: ({ data }) => ({ promise: Promise.resolve({ numPages: 2, destroy() {}, getPage: async () => ({ getViewport: () => ({ width: 10, height: 10 }), render: () => ({ promise: Promise.resolve() }) }) }) }) });
window.print = () => gedruckt.push(document.querySelectorAll('#pdfDruckSeiten img').length);`);
await lauf(`openPDFModal(null, ['d1', 'd2']); pdfDrucken()`);
ok(lauf('gedruckt.join()') === '2', 'Gegenprobe: ungestört wird gedruckt, eine Seite je Bild');
let druck = lauf(`gedruckt.length = 0; closePDFModal(); openPDFModal(null, ['d1', 'd2']); pdfDrucken()`);
lauf(`closePDFModal(); openPDFModal('d3')`);
await druck;
ok(lauf('gedruckt.length') === 0 && !lauf(`document.getElementById('pdfDruckSeiten')`), 'Dialog zu und andere Woche offen: der alte Druck startet nicht mehr');
druck = lauf(`closePDFModal(); openPDFModal(null, ['d1', 'd2']); pdfDrucken()`);
await warte(45);
lauf('closePDFModal()');
await druck;
ok(lauf('gedruckt.length') === 0, 'geschlossen, während die Seiten gezeichnet werden: ebenso');
lauf('ladePdfjs = ladePdfjsVorher');

console.log('Voller Browserspeicher');
lauf(`window.Storage.prototype.setItem = () => { throw new Error('voll'); }`);
pdf = await exportiere(`openPDFModal(null); executePDFExport()`);
ok(!!pdf, 'speichern geht weiter');
lauf('closePDFModal()');
ok(!lauf(`pdfModal.classList.contains('active')`), 'und der Dialog geht zu');

console.log('Drucken');
const modalQuelle = lies('Assets/js/berichtsheft/bh-pdf-modal.js');
ok(!/onclick="window\.print\(\)"/.test(modal.outerHTML) && modal.querySelector('#pdfDruckBtn').getAttribute('onclick').includes('pdfDrucken'), 'der Knopf druckt das PDF, nicht die Webseite');
ok(modalQuelle.includes('contentWindow.print()'), 'gedruckt wird der Rahmen mit dem PDF');

console.log(fehler ? `\n${fehler} Pruefung(en) fehlgeschlagen` : '\nalles gruen');
process.exit(fehler ? 1 : 0);
