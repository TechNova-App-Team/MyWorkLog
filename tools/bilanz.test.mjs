import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const lies = name => readFileSync(new URL('../components/performance/performance.' + name, import.meta.url), 'utf8').split('\r\n').join('\n');
const { window: w } = new JSDOM(lies('html'), { runScripts: 'outside-only' });
const el = selector => w.document.querySelector(selector);
// Der 1. Januar liegt hier noch in der letzten Kalenderwoche des Vorjahres.
w.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [2027, 0, 1, 12])); }
};
w.data = { settings: {}, entries: [] };
w.eval(lies('js'));
w.setPerfRange(30);
assert.ok(el('#view-performance').classList.contains('pf-no-data'));
assert.equal(el('.pf-entry').hidden, false);

function arbeit(date, worked, expected) {
    return { type: 'work', date, worked, expected, diff: worked - expected, shiftStart: '08:00', shiftEnd: '12:00' };
}
w.data.entries = [
    arbeit('2027-01-01', 4, 8), { ...arbeit('2027-01-01', 5, 0), shiftStart: '13:00', shiftEnd: '18:00' },
    arbeit('2026-12-26', 3, 4), arbeit('2026-12-25', 2, 4),
    { type: 'school', date: '2026-12-22', worked: 0, expected: 8, diff: 0 },
    arbeit('2026-11-12', 5, 8)
];
w.setPerfRange(30);
assert.equal(el('.pf-entry').hidden, true);
assert.equal(el('#pfTrend').textContent, '0 h');
assert.equal(el('#pfSaldoNum').textContent, '−2,0h');
assert.equal(el('#pfWorked').textContent, '22,0 h');
assert.equal(el('#pfExpected').textContent, '24,0 h');
assert.equal(el('#pfDayCounts dd').textContent, '3');
assert.equal(el('#pfBalance tbody tr td:last-child').textContent, '+1,0');
assert.equal(el('.pf-more'), null);
assert.equal(el('.pf-day').max, '29');
el('.pf-day').value = 29;
el('.pf-day').dispatchEvent(new w.Event('input'));
assert.ok(el('#pfBandTip').textContent.includes('−2,0 h'));
el('.pf-day').onpointerup({ pointerType: 'touch' });
el('.pf-day').onpointerleave({ pointerType: 'touch' });
assert.equal(el('#pfBandTip').hidden, false);
w.document.dispatchEvent(new w.Event('pointerdown'));
assert.equal(el('#pfBandTip').hidden, true);
el('#pfRhythm button').click();
assert.equal(el('.pf-rhythm__peak').textContent, el('#pfRhythm button').getAttribute('aria-label'));

w.setPerfRange(90);
assert.equal(el('#pfSaldoNum').textContent, '−5,0h');
assert.ok(el('#pfBandTip').hidden);
assert.ok(el('#pfBalance').classList.contains('is-compact'));
el('.pf-more').click();
assert.equal(el('.pf-more').getAttribute('aria-expanded'), 'true');
assert.ok(!el('#pfBalance').classList.contains('is-compact'));
w.setPerfRange(365);
const monate = [...w.document.querySelectorAll('#pfBalance tbody th')].map(th => th.textContent);
assert.equal(monate.length, 13);
assert.equal(new Set(monate).size, monate.length);
assert.equal(el('.pf-day').max, '364');
w.data.entries = [arbeit('2026-11-12', 5, 8)];
w.setPerfRange(90);
assert.equal(el('#pfTrend').textContent, '—');
assert.equal(el('.pf-more'), null);
w.setPerfRange(30);
assert.equal(el('#pfBalance table'), null);
assert.equal(el('#pfBandPlot svg'), null);
assert.equal(el('#pfRhythm button'), null);
w.close();
console.log('Bilanz: Zeiträume, Jahreswechsel, Schichten und Bedienung OK');
