import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { funktion } from './berichtsheft-laden.mjs';

const { window: w } = new JSDOM('<span id="calendarYear"></span><div id="calendarGrid"></div>', {
    runScripts: 'outside-only'
});
w.reports = [];
w.L = de => de;
w.hfLuecken = () => [];
w.eval([
    ...['getWeekNumber', 'isoWeekYear', 'isoWeekMonday'].map(n => funktion('bh-bericht.js', n)),
    ...['isoWeeksInYear', 'reportCalendarYear', 'renderCalendarHeatmap'].map(n => funktion('bh-uebersicht.js', n))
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
w.close();
