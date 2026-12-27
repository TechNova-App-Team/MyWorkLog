// Alte Jahre im Berichtsheft (Anfrage 27.12.2026: Wochen aus 2025 nachtragen).
// Eine KW ohne Jahr gibt es in jeder Ausbildung mehrmals, und `year` am Bericht ist das
// AUSBILDUNGSjahr. Jede Stelle hier hat KW 48/2025 und KW 48/2026 schon einmal verwechselt.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { funktion } from './berichtsheft-laden.mjs';

const HEUTE = '2026-12-27T12:00:00';
const { window: w } = new JSDOM(`<input id="reportWeek"><input id="reportDateFrom"><select id="reportYear">
    <option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option></select>
    <input id="searchInput"><textarea id="daily_0"></textarea>`, { runScripts: 'outside-only', url: 'https://test.local/' });
const Echt = w.Date;
w.Date = class extends Echt { constructor(...a) { super(...(a.length ? a : [HEUTE])); } static now() { return new Echt(HEUTE).getTime(); } };
w.reports = [];
w.eval(['var bhJahrSelbst = false;',
    ...['ihkCalculateAusbildungsjahr', 'bhHauptAppSettings', 'bhParseDatum', 'bhAusbildungsZeitraum'].map(n => funktion('bh-basis.js', n)),
    ...['getWeekNumber', 'isoWeekYear', 'isoWeekMonday', 'bhFormularJahr', 'getWeekDates', 'bhAusbildungsjahrFuer', 'bhBeginnGeschaetzt',
        'bhAusbildungsjahrGeschaetzt', 'bhAusbildungsjahrVorbelegen'].map(n => funktion('bh-bericht.js', n)),
    ...['hfYMD', 'hfMontag', 'hfAusDatum', 'hfJahrZusatz', 'hfKwText', 'bhNeuesteZuerst', 'reportCalendarYear'].map(n => funktion('bh-uebersicht.js', n)),
    funktion('bh-ihk-import.js', 'ihkFindReportIndex')
].join('\n'));

// Montage von `von` bis `bis`, Ausbildungsjahr je Montag aus `jahr(ymd)`
function heft(von, bis, jahr) {
    const out = [];
    for (let d = new Echt(von + 'T12:00:00'); d <= new Echt(bis + 'T12:00:00'); d = new Echt(d.getTime() + 7 * 864e5)) {
        const ymd = d.toISOString().slice(0, 10);
        out.push({ id: ymd, dateFrom: ymd, week: w.getWeekNumber(d), year: jahr(ymd) });
    }
    return out;
}
const lj = (ymd, heute) => w.bhAusbildungsjahrGeschaetzt(ymd, heute);

// ── Ausbildungsjahr ohne eingetragenen Beginn ──
assert.equal(lj('2025-11-24'), null, 'leeres Heft: nichts raten');
w.reports = heft('2026-09-07', '2026-12-14', () => 2);
assert.equal(lj('2025-11-24'), 1, 'Heft im 2. Jahr → KW 48/2025 ist das erste');
assert.equal(lj('2026-12-21'), 2, 'Gegenprobe: die laufende Woche bleibt im 2.');
w.reports = heft('2026-06-29', '2026-12-21', () => 2);       // 26 Wochen, alle mit dem Lehrjahr aus dem Assistenten
assert.equal(lj('2025-11-24'), 1, '26 Wochen, alle „2." → 2025 ist das erste');
w.reports = heft('2025-08-04', '2026-08-24', d => d < '2026-08-01' ? 1 : 2);
assert.equal(lj('2026-09-07'), 2, 'Beginn im August: im September springt nichts auf 3');
assert.equal(lj('2027-08-09'), 3, 'und im naechsten August auf 3');
w.reports = heft('2025-02-03', '2026-12-14', d => d < '2026-02-01' ? 1 : 2);
assert.equal(lj('2027-02-08'), 3, 'Beginn im Februar wird erkannt');
w.reports = [];
assert.equal(lj('2025-11-24', 2), 1, 'nur das Lehrjahr aus dem Assistenten: heute 2., 2025 das 1.');
assert.equal(lj('2026-12-21', 2), 2);
w.reports = heft('2026-09-07', '2026-12-14', () => 1);
assert.equal(lj('2026-12-21', 3), 3, 'das Lehrjahr aus dem Assistenten schlaegt alte Berichte');
w.localStorage.setItem('pdf_personal_cfg', JSON.stringify({ beginn: '01.09.2024' }));
assert.equal(lj('2025-11-24', 1), 2, 'eingetragener Beginn schlaegt jede Schaetzung');
w.localStorage.clear();

// ── Vorbelegen: Auswahl von Hand bleibt beim Wochenwechsel ──
const sel = w.document.getElementById('reportYear');
w.reports = heft('2026-09-07', '2026-12-14', () => 2);
sel.value = '2';
w.bhAusbildungsjahrVorbelegen('2025-11-24', true);
assert.equal(sel.value, '1', 'Wechsel auf 2025 stellt das Ausbildungsjahr mit um');
sel.value = '4';
w.eval('bhJahrSelbst = true');
w.bhAusbildungsjahrVorbelegen('2025-11-24', true);
assert.equal(sel.value, '4', 'von Hand gewaehlt: bleibt');

// ── „Aus Zeiterfassung füllen“ nimmt das Jahr aus dem Formular ──
let gefragt = null;
w.DAYS = [];
w.L = de => de;
w.showToast = () => {};
w._trackingToDailyText = (kw, jahr) => { gefragt = [kw, jahr]; return { texts: {}, hours: {}, total: 0, found: 0, days: 0 }; };
w.eval(funktion('bh-zeiterfassung.js', 'fillDailyFromTracking'));
w.document.getElementById('reportWeek').value = '48';
w.document.getElementById('reportDateFrom').value = '2025-11-24';
w.fillDailyFromTracking();
assert.deepEqual([...gefragt], [48, 2025], 'KW 48/2025 fragt die Zeiten von 2025 ab');

// ── Beschriftung und Reihenfolge ──
assert.equal(w.hfKwText(48, '2025-11-24'), '48/2025');
assert.equal(w.hfKwText(48, '2026-11-23'), '48');
assert.equal(w.hfKwText(1, '2025-12-29'), '1', 'KW 1/2026 beginnt 2025 und gehoert trotzdem zu 2026');
assert.equal(w.hfKwText(48, ''), '48');
const wochen = ['2026-01-26', '2025-11-24', '2026-11-23'].map(d => ({ dateFrom: d, year: 1, week: w.getWeekNumber(new Echt(d + 'T12:00:00')) }));
assert.deepEqual([...wochen].sort(w.bhNeuesteZuerst).map(r => r.dateFrom), ['2026-11-23', '2026-01-26', '2025-11-24']);

// ── IHK-Import: dieselbe KW aus einem anderen Jahr ist kein Doppel ──
const da = [{ week: 48, year: 1, dateFrom: '2026-11-23' }];
assert.equal(w.ihkFindReportIndex(da, { week: 48, year: 1, dateFrom: '2025-11-24' }), -1, 'KW 48/2025 ueberschreibt nicht KW 48/2026');
assert.equal(w.ihkFindReportIndex(da, { week: 48, year: 2, dateFrom: '2026-11-23' }), 0, 'Gegenprobe: dieselbe Woche wird gefunden');
assert.equal(w.ihkFindReportIndex([{ week: 48, year: 1 }], { week: 48, year: 1, dateFrom: '2025-11-24' }), 0, 'Altbestand ohne Datum wie bisher');

// ── Betrieb: eine Zeile je Ausbildungsjahr und KW ──
const B2B = readFileSync(new URL('../Assets/js/berichtsheft/bh-b2b-ui.js', import.meta.url), 'utf8').split('\r\n').join('\n');
const belegt = /    function platzBelegt\(report\) \{\n[\s\S]*?\n    \}\n/.exec(B2B);
assert.ok(belegt, 'platzBelegt gefunden');
w.eval(belegt[0]);
const a = { id: '1', year: 2, week: 48, dateFrom: '2026-11-23', createdAt: '2026-11-28' };
const b = { id: '2', year: 2, week: 48, dateFrom: '2025-11-24', createdAt: '2026-12-27' };
w.reports = [b, a];
assert.equal(w.platzBelegt(b), a, 'die spaeter angelegte Woche wartet');
assert.equal(w.platzBelegt(a), null, 'die zuerst angelegte geht weiter hoch');
b.year = 1;
assert.equal(w.platzBelegt(b), null, 'richtiges Ausbildungsjahr: beide gehen hoch');
for (const weg of ['async function berichteHochladen()', 'window.b2bOnReportSaved = async function']) {
    const teil = B2B.slice(B2B.indexOf(weg)).split(/\n    \};?\n/)[0];
    assert.ok(teil.includes('platzBelegt(') && teil.includes('platzMelden('), weg + ': prueft den Platz und meldet es');
}
// Eine ausgelassene Woche darf nie still bleiben: Hinweis beim Azubi, Zaehlung bei uns (ohne Inhalte)
const melden = /    function platzMelden\([\s\S]*?\n    \}\n/.exec(B2B);
assert.ok(melden, 'platzMelden gefunden');
const toasts = [], gezaehlt = [], merker = new Map();
const melde = new Function('sessionStorage', 'mwlEvent', 'showToast', 'b2bL', 'reportCalendarYear', melden[0] + 'return platzMelden;')(
    { getItem: k => merker.get(k) ?? null, setItem: (k, v) => merker.set(k, v) },
    (n, p) => gezaehlt.push([n, p]), t => toasts.push(t), de => de, r => Number(r.dateFrom.slice(0, 4)));
melde(b, a, 2, 'heft'); melde(b, a, 2, 'heft');
assert.equal(toasts.length, 1, 'beim Oeffnen je Sitzung nur einmal');
assert.ok(toasts[0].includes('KW 48/2025') && toasts[0].includes('KW 48/2026'), 'nennt beide Wochen mit Jahr');
melde(b, a, 1, 'woche');
assert.equal(toasts.length, 2, 'beim Speichern immer');
assert.deepEqual(gezaehlt, [['b2b_kw_doppelt', { anzahl: 2, wann: 'heft' }], ['b2b_kw_doppelt', { anzahl: 1, wann: 'woche' }]], 'nur Anzahl und Ort, keine Inhalte');

// ── Freigabe-Link: trifft KW + Ausbildungsjahr zwei Wochen, wird keine gestempelt ──
const FREI = readFileSync(new URL('../Assets/js/berichtsheft/bh-freigabe.js', import.meta.url), 'utf8');
assert.ok(FREI.includes('if (passend.length === 1) report = passend[0];'));

w.close();
console.log('Alte Jahre OK');
