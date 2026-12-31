#!/usr/bin/env node
// ═══ TEST: Speicherfehler im Berichtsheft ═══
//   node tools/berichtsheft-speicherfehler.test.mjs
//
// Bis v10.3.2 schluckte saveToStorage() einen gescheiterten setItem (Speicher voll/gesperrt) und gab
// nichts zurueck. Folge: „Speichern fehlgeschlagen", danach trotzdem „Berichte importiert" samt
// Konfetti und Betriebs-Abgleich; beim Speichern schloss sich das Formular und der Entwurf war weg;
// beim Loeschen/Wiederherstellen stand die Woche danach in KEINER der beiden Listen.
// Regel, die hier geprueft wird: gescheitert = alles wie vorher (Speicher UND Anzeige), kein Erfolg
// gemeldet, nichts abgeglichen, Dialog offen, zweiter Versuch geht.
//
// Echtes Seiten-Markup, echte Skripte. Attrappen: nur Toast, Konfetti und der Betriebs-Abgleich.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { parse } from 'acorn';
import { JSDOM } from 'jsdom';

let gut = 0, schlecht = 0;
const gruppe = (t) => console.log('\n▶ ' + t);
const ok = (b, name, detail) => {
    if (b) { gut++; console.log('  ok    ' + name); }
    else { schlecht++; console.log('  FEHLT ' + name + (detail !== undefined ? '\n        ' + JSON.stringify(detail) : '')); }
};
const lies = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');

const HTML = lies('pages/berichtsheft/index.html');
const BH = 'Assets/js/berichtsheft/';
const SKRIPTE = ['bh-basis.js', 'bh-text.js', 'bh-uebersicht.js', 'bh-freigabe.js', 'bh-papier.js', 'bh-bericht.js', 'bh-zeiterfassung.js',
    'bh-ui-helfer.js', 'bh-tagesmodus.js', 'bh-pdf-modal.js', 'bh-ihk-import.js', 'bh-ki.js'].map(d => lies(BH + d)).join('\n;\n');

const WOCHE = (id, week, von, bis, text) => ({ id, year: 1, week, dateFrom: von, dateTo: bis, department: 'IT', activities: text,
    mode: 'weekly', dailyActivities: null, instruction: '', school: '', hours: 38, status: 'complete' });
const ALT = [WOCHE('a1', 40, '2026-09-28', '2026-10-02', 'Alte Woche 40'), WOCHE('a2', 41, '2026-10-05', '2026-10-09', 'Alte Woche 41')];

function seite(wochen = ALT, papierkorb = []) {
    const w = new JSDOM(HTML, { runScripts: 'outside-only', url: 'https://myworklog.de/berichtsheft/', pretendToBeVisual: true }).window;
    w.matchMedia = () => ({ matches: true, addEventListener() {}, addListener() {} });
    w.scrollTo = () => {};
    w.mwlConfirm = async () => true;
    w.BHB2B = { angemeldet: () => false, client: async () => null };
    const ki = { alle: [], protokoll: [], weg: [] };
    w.MWLKiApp = { status: 'an', alle: ki.alle, init() {}, gemerkt: () => false, gewuenscht: () => false, lesenAn: () => false,
        entwuerfe: () => ki.alle.filter(a => a.daten.art === 'bericht'), protokoll: () => [], spiegelBerichteAktualisieren: async () => {},
        wochenjahr: (ymd) => +String(ymd).slice(0, 4), protokollieren: (a, text) => ki.protokoll.push(text), loeschen: async (id) => { ki.weg.push(id); } };
    w.localStorage.setItem('berichtsheft_reports', JSON.stringify(wochen));
    w.localStorage.setItem('berichtsheft_trash', JSON.stringify(papierkorb));
    // Welche Schluessel gerade nicht schreibbar sind
    const kaputt = new Set();
    const echt = w.Storage.prototype.setItem;
    w.Storage.prototype.setItem = function (k, v) {
        if (kaputt.has(k)) throw new w.DOMException('voll', 'QuotaExceededError');
        return echt.call(this, k, v);
    };
    const log = { toasts: [], konfetti: 0, abgleich: [], geloescht: [], wiederher: [] };
    w.__log = log;
    w.console.error = () => {};
    w.eval(SKRIPTE + `
;showToast = function (text, art) { __log.toasts.push([art || 'info', text]); };
launchConfetti = function () { __log.konfetti++; };
window.b2bOnReportSaved = function (r) { __log.abgleich.push(r.id); };
window.b2bOnReportDeleted = function (id) { __log.geloescht.push(id); };
window.b2bOnReportsDeleted = function (ids) { __log.geloescht.push(...ids); };
window.b2bOnReportRestored = function (r) { __log.wiederher.push(r.id); };
window.b2bOnReportsRestored = function (l) { __log.wiederher.push(...l.map(r => r.id)); };
window.__b = function (c) { return eval(c); };`);
    w.__b('loadReports()');
    const s = {
        w, log, kaputt, ki, b: w.__b, $: (id) => w.document.getElementById(id),
        platte: (k = 'berichtsheft_reports') => w.localStorage.getItem(k),
        ids: () => w.__b('reports').map(r => r.id),
        arten: () => log.toasts.map(t => t[0]),
        leeren() { log.toasts.length = 0; log.konfetti = 0; log.abgleich.length = 0; log.geloescht.length = 0; log.wiederher.length = 0; },
    };
    return s;
}
// Gemeinsame Zusage jedes gescheiterten Schreibens
function unveraendert(s, vorher, name) {
    ok(s.platte() === vorher, name + ': gespeicherte Wochen unverändert');
    ok(JSON.stringify(s.b('reports')) === vorher, name + ': Wochen in der Anzeige = gespeicherter Stand', s.ids());
    ok(s.arten().includes('error') && s.arten().every(a => a === 'error'), name + ': nur die Fehlermeldung, kein Erfolg', s.log.toasts);
    ok(s.log.konfetti === 0, name + ': kein Konfetti');
    ok(!s.log.abgleich.length && !s.log.geloescht.length && !s.log.wiederher.length, name + ': kein Abgleich mit dem Betrieb', s.log);
}

gruppe('IHK-Import');
{
    const s = seite();
    const neu = [WOCHE('ihk_41', 41, '2026-10-05', '2026-10-09', 'Neu aus dem Portal'), WOCHE('ihk_42', 42, '2026-10-12', '2026-10-16', 'Woche 42')];
    s.w.__neu = neu;
    s.b('ihkParsedWeeks = JSON.parse(JSON.stringify(__neu)); ihkParsedMeta = { name: "Test Azubi", beruf: "Koch", betrieb: "Testbetrieb", start: "01.09.2026" }');
    s.$('ihkImport').classList.add('active');
    s.b('ihkShowResult(ihkParsedMeta)');
    s.w.document.querySelectorAll('#ihkWeeksList input').forEach(cb => { cb.checked = true; });   // auch die vorhandene KW 41 ueberschreiben
    const vorher = s.platte();
    s.kaputt.add('berichtsheft_reports');
    s.b('ihkExecuteImport()');
    unveraendert(s, vorher, 'Import');
    ok(s.$('ihkImport').classList.contains('active'), 'Import: Dialog bleibt offen');
    ok(s.w.document.querySelectorAll('#ihkWeeksList input:checked').length === 2, 'Import: Auswahl bleibt stehen');
    ok(s.platte('pdf_personal_cfg') === null, 'Import: Deckblatt-Angaben nicht geschrieben', s.platte('pdf_personal_cfg'));

    s.kaputt.clear(); s.leeren();
    s.b('ihkExecuteImport()');
    const jetzt = JSON.parse(s.platte());
    ok(jetzt.length === 3 && jetzt.filter(r => r.week === 41).length === 1, 'Zweiter Versuch: 3 Wochen, KW 41 nicht doppelt', jetzt.map(r => r.id + '/' + r.week));
    ok(jetzt.find(r => r.week === 41).id === 'a2' && jetzt.find(r => r.week === 41).activities === 'Neu aus dem Portal', 'Zweiter Versuch: KW 41 ersetzt, id behalten');
    ok(s.arten().join() === 'success' && s.log.konfetti === 1 && s.log.abgleich.length === 2, 'Zweiter Versuch: Erfolg, Konfetti, 2 Wochen abgeglichen', s.log);
    ok(!s.$('ihkImport').classList.contains('active'), 'Zweiter Versuch: Dialog zu');
    ok(JSON.parse(s.platte('pdf_personal_cfg') || '{}').name === 'Test Azubi', 'Zweiter Versuch: Deckblatt-Angaben da');
}
{
    const s = seite([]);
    s.w.localStorage.removeItem('berichtsheft_reports');
    s.w.__neu = [WOCHE('ihk_42', 42, '2026-10-12', '2026-10-16', 'Woche 42')];
    s.b('ihkParsedWeeks = __neu; ihkParsedMeta = null');
    s.b('ihkShowResult({ name: "-", beruf: "-", betrieb: "-" })');
    s.kaputt.add('berichtsheft_reports');
    s.b('ihkExecuteImport()');
    ok(s.ids().length === 0 && s.platte() === null, 'Allererster Import gescheitert: Heft bleibt leer', s.ids());
}

gruppe('Bericht speichern (Formular)');
{
    const s = seite();
    const fuellen = (text) => {
        const f = { reportYear: '1', reportWeek: '42', reportDateFrom: '2026-10-12', reportDateTo: '2026-10-16', reportActivities: text, reportHours: '38' };
        for (const k in f) s.$(k).value = f[k];
        s.$('reportStatus').value = 'complete';
    };
    s.b('setMode("weekly")');
    s.$('reportModal').classList.add('active');
    fuellen('Zwei Stunden getippt');
    s.w.localStorage.setItem('berichtsheft_draft', '{"activities":"Zwei Stunden getippt"}');
    const vorher = s.platte();
    s.kaputt.add('berichtsheft_reports');
    await s.b('saveReport({ preventDefault() {} })');
    unveraendert(s, vorher, 'Speichern');
    ok(s.$('reportModal').classList.contains('active') && s.$('reportActivities').value === 'Zwei Stunden getippt', 'Speichern: Formular offen, Text noch da');
    ok(s.platte('berichtsheft_draft') !== null, 'Speichern: Entwurf nicht gelöscht');

    s.leeren();
    const still = await s.b('bhStillSpeichern()');
    ok(still === null && !s.w.document.body.classList.contains('bh-still') && s.$('reportModal').classList.contains('active'), 'Direkt aus dem Assistenten: meldet „nicht gespeichert", Formular wird sichtbar');

    s.kaputt.clear(); s.leeren();
    await s.b('saveReport({ preventDefault() {} })');
    ok(JSON.parse(s.platte()).length === 3 && s.arten().join() === 'success' && s.log.abgleich.length === 1, 'Zweiter Versuch: genau eine neue Woche', s.log);
    ok(!s.$('reportModal').classList.contains('active') && s.platte('berichtsheft_draft') === null, 'Zweiter Versuch: Formular zu, Entwurf weg');

    // Bearbeiten: der alte Text darf in der Anzeige nicht durch den ungespeicherten ersetzt sein
    s.leeren();
    s.b('editingId = "a1"'); s.$('reportModal').classList.add('active');
    fuellen('Geändert'); s.$('reportWeek').value = '40'; s.$('reportDateFrom').value = '2026-09-28';
    const v2 = s.platte();
    s.kaputt.add('berichtsheft_reports');
    await s.b('saveReport({ preventDefault() {} })');
    unveraendert(s, v2, 'Bearbeiten');
    ok(s.b('editingId') === 'a1', 'Bearbeiten: zweiter Versuch ändert dieselbe Woche statt eine neue anzulegen');
}

gruppe('Kopieren, Rückgängig, Bestätigung aufheben');
{
    const s = seite();
    const vorher = s.platte();
    s.kaputt.add('berichtsheft_reports');
    s.b('duplicateReport("a1")'); unveraendert(s, vorher, 'Duplizieren'); s.leeren();
    s.b('bhStillZurueck("a1")'); unveraendert(s, vorher, 'Direkt-Speichern rückgängig');
}
{
    const s = seite([Object.assign({}, ALT[0], { status: 'signed', approval: { state: 'approved', by: 'Herr M.' } })]);
    const vorher = s.platte();
    s.kaputt.add('berichtsheft_reports');
    await s.b('editReport("a1")');
    unveraendert(s, vorher, 'Bestätigte Woche öffnen');
    ok(!s.$('reportModal').classList.contains('active'), 'Bestätigte Woche öffnen: Formular bleibt zu, Bestätigung bleibt');
}

gruppe('Papierkorb: die Woche steht immer in genau einer Liste');
for (const [name, key] of [['Papierkorb voll', 'berichtsheft_trash'], ['Heft nicht schreibbar', 'berichtsheft_reports']]) {
    const s = seite();
    const vorher = s.platte(), tVorher = s.platte('berichtsheft_trash');
    s.kaputt.add(key);
    s.b('entferneBericht("a1")');
    unveraendert(s, vorher, 'Löschen, ' + name);
    ok(s.platte('berichtsheft_trash') === tVorher, 'Löschen, ' + name + ': Papierkorb unverändert');
    s.leeren();
    s.b('selectedIds.add("a1"); selectedIds.add("a2"); confirmBulkDelete()');
    unveraendert(s, vorher, 'Mehrere löschen, ' + name);
    ok(s.platte('berichtsheft_trash') === tVorher, 'Mehrere löschen, ' + name + ': Papierkorb unverändert');
    ok(s.b('selectedIds.size') === 2, 'Mehrere löschen, ' + name + ': Auswahl bleibt');
    s.kaputt.clear(); s.leeren();
    s.b('entferneBericht("a1")');
    ok(JSON.parse(s.platte()).length === 1 && JSON.parse(s.platte('berichtsheft_trash')).length === 1 && s.log.geloescht.join() === 'a1', 'Zweiter Versuch: gelöscht, liegt im Papierkorb');
}
for (const [name, key] of [['Heft voll', 'berichtsheft_reports'], ['Papierkorb nicht schreibbar', 'berichtsheft_trash']]) {
    const s = seite([ALT[0]], [{ report: ALT[1], deletedAt: new Date().toISOString() }]);
    const vorher = s.platte(), tVorher = s.platte('berichtsheft_trash');
    s.kaputt.add(key);
    s.b('restoreReport("a2")');
    unveraendert(s, vorher, 'Wiederherstellen, ' + name);
    ok(s.platte('berichtsheft_trash') === tVorher, 'Wiederherstellen, ' + name + ': Woche liegt weiter im Papierkorb', s.platte('berichtsheft_trash'));
    s.leeren();
    s.b('restoreReports(["a2"])');
    unveraendert(s, vorher, 'Mehrere wiederherstellen, ' + name);
    ok(s.platte('berichtsheft_trash') === tVorher, 'Mehrere wiederherstellen, ' + name + ': liegen weiter im Papierkorb');
    s.kaputt.clear(); s.leeren();
    s.b('restoreReport("a2")');
    ok(JSON.parse(s.platte()).length === 2 && s.platte('berichtsheft_trash') === '[]' && s.log.wiederher.join() === 'a2', 'Zweiter Versuch: wieder im Heft, Papierkorb leer');
}
{
    // Der Fall, wegen dem beim Loeschen zuerst das Heft geschrieben wird: Speicher randvoll, aber die
    // Woche selbst macht den Platz frei. Haekelt man zuerst den Papierkorb an, ginge Loeschen nie.
    const s = seite([Object.assign({}, ALT[0], { activities: 'x'.repeat(5000) }), ALT[1]]);
    const summe = () => (s.platte() || '').length + (s.platte('berichtsheft_trash') || '').length;
    const grenze = summe() + 200, echt = s.w.Storage.prototype.setItem;
    s.w.Storage.prototype.setItem = function (k, v) {
        const andere = k === 'berichtsheft_reports' ? 'berichtsheft_trash' : 'berichtsheft_reports';
        if (/^berichtsheft_(reports|trash)$/.test(k) && v.length + (s.platte(andere) || '').length > grenze) throw new s.w.DOMException('voll', 'QuotaExceededError');
        return echt.call(this, k, v);
    };
    s.b('entferneBericht("a1")');
    ok(JSON.parse(s.platte()).length === 1 && JSON.parse(s.platte('berichtsheft_trash')).length === 1, 'Löschen klappt auch bei fast vollem Speicher');
    s.leeren();
    s.b('restoreReport("a1")');
    ok(JSON.parse(s.platte()).length === 2 && s.platte('berichtsheft_trash') === '[]', 'Wiederherstellen ebenso');
}

gruppe('Import aus der Zeiterfassung');
{
    const s = seite();
    s.w.localStorage.setItem('tg_pro_data', JSON.stringify({ entries: [{ date: '2026-11-03', worked: 8, type: 'work' }, { date: '2026-11-10', worked: 8, type: 'work' }], settings: {} }));
    const vorher = s.platte();
    s.kaputt.add('berichtsheft_reports');
    await s.b('autoFillFromTimeTracker()');
    unveraendert(s, vorher, 'Zeiterfassung');
    s.kaputt.clear(); s.leeren();
    await s.b('autoFillFromTimeTracker()');
    ok(JSON.parse(s.platte()).length === 4 && s.arten().join() === 'success', 'Zweiter Versuch: 2 Wochen dazu', s.log.toasts);
}

gruppe('Antwort des Ausbilders');
{
    const s = seite();
    s.w.MWLCodec = { decode: async () => ({ v: 1, by: 'Herr M.', ds: [{ r: 'a1', w: 40, y: 1, s: 'approved' }] }) };
    const vorher = s.platte();
    s.kaputt.add('berichtsheft_reports');
    ok(await s.b('bhApplyResponse("x")') === false, 'Freigabe: meldet „nicht angewendet", der Code bleibt im Feld');
    unveraendert(s, vorher, 'Freigabe');
    s.kaputt.clear(); s.leeren();
    ok(await s.b('bhApplyResponse("x")') === true && JSON.parse(s.platte())[0].status === 'signed', 'Zweiter Versuch: Woche ist freigegeben');
}

gruppe('Aufträge des KI-Assistenten');
{
    const s = seite();
    s.ki.alle.push({ id: 'k1', daten: { art: 'bericht_aendern', jahr: 2026, kw: 40, felder: { taetigkeiten: 'Von der KI' } } },
        { id: 'k2', daten: { art: 'bericht_loeschen', jahr: 2026, kw: 41 } });
    const vorher = s.platte();
    s.kaputt.add('berichtsheft_reports');
    await s.w.__bhki.aendernUndLoeschen();
    unveraendert(s, vorher, 'KI-Auftrag');
    ok(s.ki.weg.length === 0, 'KI-Auftrag: beide Aufträge bleiben im Briefkasten', s.ki.weg);
    ok(s.ki.protokoll.length === 1 && /^NICHT geändert/.test(s.ki.protokoll[0]), 'KI-Auftrag: Protokoll sagt „NICHT geändert"', s.ki.protokoll);
    s.kaputt.clear(); s.leeren(); s.ki.protokoll.length = 0;
    await s.w.__bhki.aendernUndLoeschen();
    const jetzt = JSON.parse(s.platte());
    ok(jetzt.length === 1 && jetzt[0].activities === 'Von der KI' && s.ki.weg.join() === 'k1,k2', 'Zweiter Versuch: beide ausgeführt und erst dann entfernt', s.ki);
}

{
    // Neue Woche vom Assistenten: laeuft ueber saveReport(), nicht direkt ueber saveToStorage()
    const s = seite();
    s.ki.alle.push({ id: 'n1', daten: { art: 'bericht', jahr: 2026, kw: 45, taetigkeiten: 'Neu von der KI', stunden: 40 } });
    const vorher = s.platte();
    s.kaputt.add('berichtsheft_reports');
    ok(await s.w.__bhki.selbstAnlegen() === false, 'KI legt Woche an: meldet „gescheitert", Änderungsaufträge warten');
    unveraendert(s, vorher, 'KI legt Woche an');
    ok(s.ki.weg.length === 0 && s.ki.protokoll.length === 1 && /^NICHT angelegt/.test(s.ki.protokoll[0]), 'KI legt Woche an: Entwurf bleibt, Protokoll ehrlich', s.ki.protokoll);
    ok(!s.$('reportModal').classList.contains('active'), 'KI legt Woche an: Formular geht wieder zu');
    s.kaputt.clear(); s.leeren();
    ok(await s.w.__bhki.selbstAnlegen() === true && JSON.parse(s.platte()).some(r => r.week === 45) && s.ki.weg.join() === 'n1', 'Zweiter Versuch: Woche da, Entwurf entfernt');
}
{
    // Erster Auftrag klappt, zweiter nicht: der Erfolgs-Hinweis ersetzt den Fehler-Hinweis im Bild
    const s = seite();
    s.ki.alle.push({ id: 'k1', daten: { art: 'bericht_aendern', jahr: 2026, kw: 40, felder: { taetigkeiten: 'Neu 40' } } },
        { id: 'k2', daten: { art: 'bericht_aendern', jahr: 2026, kw: 41, felder: { taetigkeiten: 'Neu 41' } } });
    s.w.MWLKiApp.loeschen = async (id) => { s.ki.weg.push(id); s.kaputt.add('berichtsheft_reports'); };
    await s.w.__bhki.aendernUndLoeschen();
    const letzter = s.log.toasts[s.log.toasts.length - 1];
    ok(letzter[0] === 'error' && /KW 40\/2026 geändert/.test(letzter[1]) && /KW 41\/2026 nicht/.test(letzter[1]), 'Teilweise geklappt: der letzte Hinweis nennt beides', letzter);
    ok(s.ki.weg.join() === 'k1', 'Teilweise geklappt: der offene Auftrag bleibt', s.ki.weg);
}

gruppe('Währenddessen passiert etwas anderes');
{
    // KW 40 bearbeiten, in einem anderen Tab geloescht, erster Versuch scheitert
    const s = seite();
    s.b('editingId = "a1"; setMode("weekly")'); s.$('reportModal').classList.add('active');
    for (const [k, v] of Object.entries({ reportYear: '1', reportWeek: '40', reportDateFrom: '2026-09-28', reportDateTo: '2026-10-02', reportActivities: 'Lang getippt', reportHours: '38' })) s.$(k).value = v;
    s.w.localStorage.setItem('berichtsheft_reports', JSON.stringify([ALT[1]]));
    s.w.localStorage.setItem('berichtsheft_trash', JSON.stringify([{ report: ALT[0], deletedAt: new Date().toISOString() }]));
    s.kaputt.add('berichtsheft_reports'); await s.b('saveReport({ preventDefault() {} })'); s.kaputt.clear();
    await s.b('saveReport({ preventDefault() {} })');
    const neu = JSON.parse(s.platte()).find(r => r.activities === 'Lang getippt');
    ok(neu && neu.id !== 'a1', 'Woche nebenan gelöscht: der getippte Text wird trotzdem gespeichert, mit eigener id', s.platte());
    s.b('restoreReport("a1")');
    ok(JSON.parse(s.platte()).filter(r => r.week === 40).map(r => r.activities).sort().join('|') === 'Alte Woche 40|Lang getippt', 'Alte Fassung aus dem Papierkorb zurück: beide Texte da');
}
{
    // Waehrend „Trotzdem bearbeiten?" offen ist, laedt ein Fehlschlag reports neu
    const s = seite([Object.assign({}, ALT[0], { status: 'signed', approval: { state: 'approved', by: 'Herr M.' } })]);
    let fragen = 0;
    s.w.mwlConfirm = async () => { if (!fragen++) { s.kaputt.add('berichtsheft_reports'); s.b('saveToStorage()'); s.kaputt.clear(); } return true; };
    await s.b('editReport("a1")');
    const r = JSON.parse(s.platte())[0];
    ok(!r.approval && r.status === 'complete' && fragen === 2, 'Bestätigung aufheben trifft die aktuelle Woche, nicht ein altes Objekt', r);
}
for (const [name, einspielen] of [['selbes Objekt', 'Object.assign(reports[0], __frei)'], ['neu geladen', 'reports = [Object.assign({}, reports[0], __frei)]']]) {
    // Waehrend der Frage zeichnet der Betrieb die Woche ab: die Freigabe darf der Azubi nicht aufheben
    const s = seite([Object.assign({}, ALT[0], { status: 'signed', approval: { state: 'approved', by: 'Herr M.' } })]);
    s.w.__frei = { approval: { state: 'approved', server: true, by: 'Betrieb' } };
    let hinweise = 0;
    s.w.mwlAlert = async () => { hinweise++; };
    s.w.mwlConfirm = async () => { s.b(einspielen); return true; };
    await s.b('editReport("a1")');
    ok(s.b('reports[0].approval && reports[0].approval.server') === true && hinweise === 1 && !s.$('reportModal').classList.contains('active'),
        'Betrieb zeichnet während der Frage ab (' + name + '): Freigabe bleibt, Formular zu', s.b('reports[0].approval'));
}
{
    // Der KI-Briefkasten legt Wochen ueber dasselbe Formular an, in dem der Nutzer gerade schreibt
    const s = seite();
    s.ki.alle.push({ id: 'n1', daten: { art: 'bericht', jahr: 2026, kw: 45, taetigkeiten: 'Neu von der KI', stunden: 40 } });
    s.b('editingId = "a1"; setMode("weekly")'); s.$('reportModal').classList.add('active'); s.$('reportActivities').value = 'Mein Text';
    ok(await s.w.__bhki.selbstAnlegen() === false && s.$('reportActivities').value === 'Mein Text' && s.b('editingId') === 'a1' && s.ki.weg.length === 0,
        'KI wartet, solange das Formular offen ist', s.$('reportActivities').value);
    // Formular zu, aber ein Entwurf von vorhin liegt noch da
    s.$('reportModal').classList.remove('active'); s.b('editingId = null');
    const entwurf = JSON.stringify({ activities: 'Mein halber Entwurf von vorhin', savedAt: Date.now() });
    s.w.localStorage.setItem('berichtsheft_draft', entwurf);
    let gefragt = 0; s.w.mwlConfirm = async () => { gefragt++; return true; };
    s.kaputt.add('berichtsheft_reports'); await s.w.__bhki.selbstAnlegen(); s.kaputt.clear();
    ok(s.platte('berichtsheft_draft') === entwurf, 'KI scheitert: eigener Entwurf bleibt');
    await s.w.__bhki.selbstAnlegen();
    await new Promise(r => setTimeout(r, 1700));   // Autospeicher vom Ausfuellen
    ok(JSON.parse(s.platte()).some(r => r.week === 45) && s.platte('berichtsheft_draft') === entwurf && gefragt === 0, 'KI legt an: eigener Entwurf bleibt, keine Rückfrage', s.platte('berichtsheft_draft'));
    s.b('clearDraft()');
    ok(s.platte('berichtsheft_draft') === null, 'Gegenprobe: danach lässt sich der Entwurf normal löschen');
}
{
    // Autospeicher laeuft 1,5 s nach der letzten Eingabe
    const s = seite();
    const tippen = (t) => { s.$('reportActivities').value = t; s.b('clearTimeout(autoSaveTimer); autoSaveTimer = setTimeout(saveDraft, 1500)'); };   // wie bh-start.js
    s.b('openNewReportModal(); setMode("weekly")');
    tippen('Erster und zweiter Absatz'); s.$('reportModal').classList.remove('active');   // Klick neben das Formular
    await new Promise(r => setTimeout(r, 1700));
    ok((JSON.parse(s.platte('berichtsheft_draft')) || {}).activities === 'Erster und zweiter Absatz', 'Daneben geklickt: der letzte Satz ist im Entwurf', s.platte('berichtsheft_draft'));
    s.b('clearDraft(); openNewReportModal(); setMode("weekly")');
    s.$('reportWeek').value = '46'; s.$('reportDateFrom').value = '2026-11-09'; s.$('reportDateTo').value = '2026-11-13';
    tippen('Fertiger Bericht zur Woche 46');
    ok(await s.b('saveReport({ preventDefault() {} })') === true, 'Gegenprobe: gespeichert');
    await new Promise(r => setTimeout(r, 1700));
    ok(s.platte('berichtsheft_draft') === null, 'Gespeichert: der Text kommt nicht als Entwurf zurück', s.platte('berichtsheft_draft'));

    // Daneben geklickt, und noch vor dem Autospeicher legt die KI eine Woche an
    s.ki.alle.push({ id: 'n1', daten: { art: 'bericht', jahr: 2026, kw: 45, taetigkeiten: 'Neu von der KI', stunden: 40 } });
    s.b('openNewReportModal(); setMode("weekly")'); tippen('Noch nicht gesichert, daneben geklickt'); s.$('reportModal').classList.remove('active');
    await s.w.__bhki.selbstAnlegen();
    ok((JSON.parse(s.platte('berichtsheft_draft')) || {}).activities === 'Noch nicht gesichert, daneben geklickt' && JSON.parse(s.platte()).some(r => r.week === 45),
        'KI direkt danach: Text vorher gesichert', s.platte('berichtsheft_draft'));
}
{
    // Der Autospeicher vom Ausfuellen darf den eigenen Entwurf auch dann nicht ersetzen, wenn das Anlegen laenger
    // als 1,5 s dauert (Loeschen im Briefkasten geht ans Netz) oder abstuerzt
    const entwurf = JSON.stringify({ activities: 'Mein halber Entwurf von vorhin', savedAt: Date.now() });
    const faelle = [['Netz langsam', (s) => { s.w.MWLKiApp.loeschen = () => new Promise(r => setTimeout(r, 1700)); }],
        ['Anlegen stürzt ab', (s) => { s.b('saveReport = async () => { throw new Error("kaputt"); }'); s.w.console.warn = () => {}; }]];
    await Promise.all(faelle.map(async ([name, stoerung]) => {
        const s = seite(); stoerung(s);
        // wie bh-start.js und das oninput der Tagesfelder (laufen hier nicht)
        let ausgeloest = 0;
        s.w.__tippen = () => { ausgeloest++; s.b('clearTimeout(autoSaveTimer); autoSaveTimer = setTimeout(saveDraft, 1500)'); };
        s.$('reportActivities').addEventListener('input', s.w.__tippen);
        s.w.localStorage.setItem('berichtsheft_draft', entwurf);
        s.ki.alle.push({ id: 'n1', daten: { art: 'bericht', jahr: 2026, kw: 45, taetigkeiten: 'Text der KI, lang genug', stunden: 40 } });
        await s.w.__bhki.selbstAnlegen();
        await new Promise(r => setTimeout(r, 1700));
        ok(s.platte('berichtsheft_draft') === entwurf, 'KI, ' + name + ': eigener Entwurf bleibt', s.platte('berichtsheft_draft'));
        ok(ausgeloest > 0, 'Gegenprobe: das Ausfüllen löst den Autospeicher aus');
    }));
}
{
    // Ganzer Durchlauf: wartet auf das Formular, laeuft nie doppelt, holt danach alles nach
    const s = seite();
    let geladen = 0;
    Object.assign(s.w.BHB2B, { angemeldet: () => true });
    Object.assign(s.w.MWLKiApp, { gemerkt: () => true, laden: async () => { geladen++; if (geladen === 1) s.$('reportModal').classList.add('active'); }, verbindungen: async () => [1] });
    s.ki.alle.push({ id: 'n1', daten: { art: 'bericht', jahr: 2026, kw: 45, taetigkeiten: 'Neu von der KI', stunden: 40 } });
    let fertig = 0;
    const p = s.w.__bhki.pruefen(true).then(() => { fertig++; }), q = s.w.__bhki.pruefen(true).then(() => { fertig++; });
    await new Promise(r => setTimeout(r, 50));
    ok(fertig === 0 && geladen === 1 && JSON.parse(s.platte()).length === 2, 'Formular geht beim Laden auf: Durchlauf wartet', [fertig, geladen]);
    s.$('reportModal').classList.remove('active');
    await Promise.race([Promise.all([p, q]), new Promise(r => setTimeout(r, 3000))]);
    ok(fertig === 2 && geladen === 2 && JSON.parse(s.platte()).filter(r => r.week === 45).length === 1, 'Formular zu: neu geladen, Woche genau einmal angelegt', [fertig, geladen, s.platte()]);

    const z = seite();
    Object.assign(z.w.BHB2B, { angemeldet: () => true });
    Object.assign(z.w.MWLKiApp, { gemerkt: () => true, laden: async () => {}, verbindungen: async () => [1] });
    z.ki.alle.push({ id: 'n1', daten: { art: 'bericht', jahr: 2026, kw: 45, taetigkeiten: 'Neu', stunden: 40 } }, { id: 'n2', daten: { art: 'bericht', jahr: 2026, kw: 40, taetigkeiten: 'Andere Fassung' } });
    z.kaputt.add('berichtsheft_reports'); await z.w.__bhki.pruefen(true);
    const zeilen = [...z.$('bhKiLeiste').querySelectorAll('.bh-ki-text')].map(e => e.textContent);
    ok(zeilen.length === 2 && /KW 45.*noch nicht angelegt/.test(zeilen[0]) && /KW 40.*gibt es schon/.test(zeilen[1]), 'Leiste behauptet bei nicht angelegten Wochen nicht „gibt es schon“', zeilen);
}
{
    // Auch Lesen gesperrt: die ungespeicherte Kopie darf beim naechsten Speichern nicht mit hinein
    const s = seite();
    const lesen = s.w.Storage.prototype.getItem;
    s.w.Storage.prototype.getItem = function () { throw new s.w.DOMException('gesperrt', 'SecurityError'); };
    s.b('duplicateReport("a1")');
    s.w.Storage.prototype.getItem = lesen;
    ok(s.ids().join() === 'a1,a2', 'Speicher ganz gesperrt: Anzeige zurück auf dem letzten gespeicherten Stand', s.ids());
}
{
    // Nach dem ersten Schreiben geht gar nichts mehr, auch das Zuruecknehmen nicht
    for (const [name, tun] of [['Löschen', 'entferneBericht("a1")'], ['Wiederherstellen', 'restoreReport("a3")']]) {
        const s = seite(ALT, [{ report: WOCHE('a3', 42, '2026-10-12', '2026-10-16', 'Im Papierkorb'), deletedAt: new Date().toISOString() }]);
        const echt = s.w.Storage.prototype.setItem; let n = 0;
        s.w.Storage.prototype.setItem = function (k, v) { if (++n > 1) throw new s.w.DOMException('voll', 'QuotaExceededError'); return echt.call(this, k, v); };
        s.b(tun);
        const da = (s.platte() + s.platte('berichtsheft_trash'));
        ok(['a1', 'a2', 'a3'].every(id => da.includes('"id":"' + id + '"')), name + ' bricht mittendrin ab: keine Woche verschwindet', da.slice(0, 200));
    }
}

gruppe('Abgleich mit dem Betrieb (bh-b2b-ui.js)');
{
    const ui = lies(BH + 'bh-b2b-ui.js');
    const i = ui.indexOf('window.b2bOnReportSaved = async function'), j = ui.indexOf('\n    };\n', i) + 5;
    const p = ui.indexOf('function platzBelegt('), platz = ui.slice(p, ui.indexOf('\n    }\n', p) + 6);
    const gesendet = [];
    let weiter;
    const f = new Function('window', 'BHB2B', 'erOffen', 'bestaetigt', 'var reports = []; ' + platz + ui.slice(i, j + 2) + '; return window.b2bOnReportSaved;')({},
        { angemeldet: () => true, status: () => new Promise(r => { weiter = () => r({ rolle: 'azubi', betriebId: 'b' }); }), berichtHoch: async (r) => { gesendet.push(r.activities); } }, [], () => 'b');
    const bericht = { id: 'a1', activities: 'gespeichert' };
    const lauf = f(bericht);
    bericht.activities = 'danach geändert, nie gespeichert';
    weiter(); await lauf;
    ok(gesendet.join() === 'gespeichert', 'Einzelne Woche: es geht der gespeicherte Stand hinaus', gesendet);

    // Sammelabgleich: waehrend KW 40 hochgeht, wird KW 41 gespeichert, KW 42 geloescht und KW 40 selbst geaendert
    const a = ui.indexOf('async function berichteHochladen()'), b = ui.indexOf('\n    }\n', a) + 6;
    const hoch = [], gemeldet = [], w = { platzMelden: (r, andere, n) => gemeldet.push(r.id + '/' + andere.id + '/' + n), reports: [{ id: '40', t: 'alt' }, { id: '41', t: 'alt' }, { id: '42', t: 'alt' }] };
    const alle = new Function('w', 'BHB2B', 'with (w) { ' + platz + ui.slice(a, b) + '; return berichteHochladen; }')(w, { berichtHoch: async (r) => {
        const beim = r.t;
        if (!hoch.length) { w.reports[0].t = 'neu'; w.reports = [w.reports[0], { id: '41', t: 'neu' }]; }
        await null;
        hoch.push(r.id + beim + (r.t === beim ? '' : '!'));
        return true;
    } });
    await alle();
    ok(hoch.join() === '40alt,40neu,41neu', 'Alle Wochen: je Woche zuletzt der aktuelle Stand, Gelöschtes geht nicht mehr hinaus', hoch);

    // Alte Importe: dieselbe id in zwei Jahren
    hoch.length = 0; hoch.push('x');
    w.reports = [{ id: 'k', dateFrom: '2025-09-29', t: 'A' }, { id: 'k', dateFrom: '2026-09-28', t: 'B' }];
    await alle();
    ok(hoch.slice(1).join() === 'kA,kB', 'Alle Wochen: gleiche id in zwei Jahren, beide gehen hinaus', hoch);

    // KW 48 aus zwei Jahren im selben Ausbildungsjahr: am Server nur EINE Zeile. Die zuerst angelegte geht hinaus
    hoch.length = 0; hoch.push('x');
    w.reports = [{ id: 'n', year: 2, week: 48, dateFrom: '2025-11-24', createdAt: '2026-12-27', t: 'nachgetragen' }, { id: 'e', year: 2, week: 48, dateFrom: '2026-11-23', createdAt: '2026-11-28', t: 'erste' }];
    await alle();
    ok(hoch.slice(1).join() === 'eerste', 'Alle Wochen: KW 48/2025 überschreibt KW 48/2026 beim Betrieb nicht', hoch);
    ok(gemeldet.join() === 'n/e/1', 'Alle Wochen: die ausgelassene Woche wird gemeldet, nicht verschluckt', gemeldet);
    hoch.length = 0; hoch.push('x');
    w.reports[0].year = 1;
    await alle();
    ok(hoch.slice(1).join() === 'nnachgetragen,eerste', 'Gegenprobe: mit richtigem Ausbildungsjahr gehen beide hinaus', hoch);
    ok(gemeldet.length === 1, 'Gegenprobe: dann keine Meldung', gemeldet);

    // Freigabe einspielen: der Text aendert sich waehrend der Signaturpruefung
    const c = ui.indexOf('async function freigabenEinspielen('), d = ui.indexOf('\n    }\n', c) + 6;
    for (const aendert of [true, false]) {
        const z = { reports: [{ id: '40', activities: 'alt', status: 'complete' }], saveToStorage: () => true };
        const spiel = new Function('w', 'BHB2B', 'with (w) { ' + ui.slice(c, d) + '; return freigabenEinspielen; }')(z, {
            berichtVeraendert: async () => false, freigabePruefen: async () => { if (aendert) z.reports[0].activities = 'neu'; return { sig: 'gueltig', trust: 'known' }; } });
        await spiel({ 40: { state: 'approved', pruefsumme: 'x', server: true } });
        ok(z.reports[0].status === (aendert ? 'complete' : 'signed'), aendert ? 'Freigabe für alten Text sperrt den neuen nicht' : 'Gegenprobe: unveränderte Woche wird abgezeichnet', z.reports[0]);
    }
}

gruppe('Kein Aufrufer übergeht das Ergebnis');
{
    const dateien = readdirSync(new URL('../' + BH, import.meta.url)).filter(d => d.endsWith('.js')).map(d => BH + d);
    const pass = new URL('../pass/js/', import.meta.url);
    if (existsSync(pass)) dateien.push(...readdirSync(pass).filter(d => d.endsWith('.js')).map(d => 'pass/js/' + d));   // gitignored, in CI nicht da
    const aufrufe = [], blind = [];
    for (const d of dateien) {
        const text = lies(d);
        const gang = (k, eltern) => {
            if (!k || typeof k.type !== 'string') return;
            if (k.type === 'CallExpression' && k.callee.type === 'Identifier' && ['saveToStorage', 'saveTrash'].includes(k.callee.name)) {
                const wo = d + ':' + text.slice(0, k.start).split('\n').length;
                aufrufe.push(wo);
                // Ergebnis verworfen: der Aufruf steht als eigene Anweisung da
                if (eltern.type === 'ExpressionStatement') blind.push(wo);
            }
            for (const f in k) {
                const v = k[f];
                if (Array.isArray(v)) v.forEach(x => gang(x, k)); else if (v && typeof v === 'object') gang(v, k);
            }
        };
        gang(parse(text, { ecmaVersion: 'latest' }), {});
    }
    // Abgleich verwaister Cloud-Zeilen beim Oeffnen des Papierkorbs: meldet nichts, liest danach neu ein.
    const erlaubt = blind.filter(b => /bh-bericht\.js/.test(b));
    ok(blind.length === erlaubt.length && erlaubt.length <= 1, 'saveToStorage()/saveTrash() nie als nackte Anweisung', blind);
    ok(aufrufe.length >= 15, 'Gegenprobe: Aufrufe gefunden', aufrufe.length);
}

console.log(`\n${gut} ok, ${schlecht} fehlgeschlagen`);
process.exit(schlecht || gut < 145 ? 1 : 0);
