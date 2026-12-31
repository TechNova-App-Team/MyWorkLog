import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { funktion } from './berichtsheft-laden.mjs';

const { window: w } = new JSDOM('<span id="calendarYear"></span><div id="calendarNav" hidden><button></button><button></button></div><div id="calendarGrid"></div>', {
    runScripts: 'outside-only'
});
w.reports = [];
w.L = de => de;
w.hfLuecken = () => [];
w.hfAusDatum = s => s ? new Date(s + 'T12:00:00') : null;
w.statusPriority = s => ({ incomplete: 1, complete: 2, signed: 3 })[s] || 0;
w.beginn = null;
w.bhAusbildungsZeitraum = () => ({ beginn: w.beginn, ende: null });
w.eval(['var hfJahrGewaehlt = null;',
    funktion('bh-freigabe.js', 'bhIsLocked'),
    ...['getWeekNumber', 'isoWeekYear', 'isoWeekMonday'].map(n => funktion('bh-bericht.js', n)),
    ...['isoWeeksInYear', 'reportCalendarYear', 'hfErstesJahr', 'hfJahrBlaettern', 'hfJahrKnoepfe', 'renderCalendarHeatmap'].map(n => funktion('bh-uebersicht.js', n))
].join('\n'));

for (const [tag, jahr, kw] of [
    ['2027-01-01', 2026, 53],
    ['2027-01-02', 2026, 53],
    ['2027-01-03', 2026, 53],
    ['2027-01-04', 2027, 1],
    ['2024-12-30', 2025, 1]
]) {
    w.Date = class extends Date {
        constructor(...args) { super(...(args.length ? args : [tag + 'T12:00:00'])); }
    };
    w.renderCalendarHeatmap();
    assert.equal(w.document.getElementById('calendarYear').textContent, String(jahr), tag);
    const aktuell = w.document.querySelectorAll('#calendarGrid .is-now');
    assert.equal(aktuell.length, 1, tag);
    assert.equal(aktuell[0].dataset.week, String(kw), tag);
    assert.equal(aktuell[0].tabIndex, 0, tag);
    console.log(tag, 'OK', kw, jahr);
}

// Blaettern ins Vorjahr (Anfrage 27.12.2026: Berichte in 2026 da, 2025 unerreichbar)
w.Date = class extends Date { constructor(...args) { super(...(args.length ? args : ['2026-12-27T12:00:00'])); } };
w.reports = [{ week: 48, dateFrom: '2026-11-23', status: 'complete' }];
const jahr = () => w.document.getElementById('calendarYear').textContent;
const nav = w.document.getElementById('calendarNav');
const [zurueck, vor] = nav.querySelectorAll('button');
w.renderCalendarHeatmap();
assert.equal(jahr(), '2026');
assert.equal(nav.hidden, false);
assert.equal(vor.disabled, true, 'nicht in die Zukunft');
w.hfJahrBlaettern(-1);
assert.equal(jahr(), '2025');
assert.equal(w.document.querySelector('#calendarGrid [data-week="48"]').getAttribute('onclick'), 'openWeek(48, 2025)');
assert.equal(w.document.querySelectorAll('#calendarGrid .is-haken').length, 0, 'KW 48/2026 leuchtet nicht in 2025');
assert.equal(vor.getAttribute('aria-label'), 'Jahr 2026 zeigen');
for (let i = 0; i < 9; i++) w.hfJahrBlaettern(-1);
assert.equal(jahr(), '2023', 'ohne Ausbildungsbeginn drei Jahre zurueck');
assert.equal(zurueck.disabled, true);
w.beginn = new Date('2025-09-01T12:00:00');
w.renderCalendarHeatmap();
assert.equal(jahr(), '2025', 'mit Beginn 09/2025 ist 2025 das erste Jahr');
w.beginn = new Date('2026-09-01T12:00:00');
w.renderCalendarHeatmap();
assert.equal(nav.hidden, true, 'nur ein Jahr: keine Pfeile');
console.log('Blaettern OK');
w.close();
