import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const quelle = ['Assets/js/feiertage.js', 'components/core/school-rules.js', 'components/core/vacation-holidays.js'].map(d => readFileSync(d, 'utf8').split('\r\n').join('\n')).join('\n;\n');
function planer(eintraege = [], mode = 'days') {
    const { window: w } = new JSDOM('<input id="inpDate" value="2026-12-24">', {
        runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://myworklog.de/'
    });
    w.Date = class extends Date {
        constructor(...args) { super(...(args.length ? args : [2026, 11, 22, 12])); }
    };
    w.data = { entries: eintraege, settings: { hours: [0, 8.8, 8.8, 8.8, 8.8, 4.8, 0], vacation: { mode } } };
    w.toLocalISODate = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
    w.save = () => { w.gespeichert = true; };
    w.getEntryJobId = e => e.jobId || 'primary';
    w.showCustomMessage = () => {};
    w.eval(quelle);
    w.openVacationPicker('vacation');
    const $ = sel => w.document.querySelector(sel);
    function datum(feld, wert, i = 0) {
        const el = $('[data-vp-range="' + i + '"][data-vp-field="' + feld + '"]');
        el.value = wert;
        el.dispatchEvent(new w.Event('change'));
    }
    datum('end', '2027-01-04');
    return { w, $, datum };
}

for (const mode of ['days', 'hours']) {
    const { w, $, datum } = planer([], mode);
    $('#vpAddRange').click();
    datum('start', '2026-12-25', 1);
    datum('end', '2027-01-01', 1);
    assert.match($('#vpCount').textContent, /2 Feiertage/);
    $('#vpCommit').click();
    assert.ok(w.gespeichert);
    assert.equal(w.data.entries.length, 8);
    assert.equal(w.data.settings.vacation.used, mode === 'days' ? 5 : 44);
    for (const [tag, name] of [['2026-12-25', '1. Weihnachtstag'], ['2027-01-01', 'Neujahr']]) {
        const e = w.data.entries.find(e => e.date === tag);
        assert.equal(e.type, 'holiday');
        assert.ok(e.info.includes(name));
        assert.deepEqual([e.worked, e.expected, e.diff], [4.8, 4.8, 0]);
    }
    assert.equal(w.data.entries.filter(e => e.type === 'vacation').length, 6);
    w.close();
}

{
    const alt = [{ date: '2026-12-25', type: 'work', worked: 3 }, { date: '2027-01-01', type: 'holiday' }];
    const { w, $ } = planer(alt);
    $('#vpCommit').click();
    assert.equal(w.data.entries.length, 8);
    for (const e of alt) assert.ok(w.data.entries.includes(e));
    w.close();
}

{
    const { w, $ } = planer();
    $('.vp-tab[data-vp-mode="days"]').click();
    $('[data-vp-iso="2026-12-25"]').click();
    $('#vpCommit').click();
    assert.equal(w.data.entries[0].type, 'holiday');
    assert.equal(w.data.settings.vacation.used, 0);
    w.close();
}
for (const land of ['BY', 'BE']) {
    const { w, $, datum } = planer();
    w.data.settings.bundesland = land;
    datum('start', '2031-01-06');
    datum('end', '2031-01-06');
    $('#vpCommit').click();
    assert.equal(w.data.entries[0].type, land === 'BY' ? 'holiday' : 'vacation');
    w.close();
}

{
    const { w, $, datum } = planer();
    datum('start', '2026-12-26');
    datum('end', '2026-12-26');
    assert.ok($('#vpCommit').disabled);
    $('#vpSkipWE').click();
    $('#vpCommit').click();
    const e = w.data.entries[0];
    assert.deepEqual([e.type, e.worked, e.expected, e.diff], ['holiday', 0, 0, 0]);
    w.close();
}

{
    const { w, $, datum } = planer();
    datum('start', '2026-12-25');
    datum('end', '2026-12-25');
    $('#vpFeiertage').click();
    $('#vpCommit').click();
    assert.equal(w.data.entries[0].type, 'vacation');
    w.close();
}
console.log('Urlaub mit Feiertagen: Jahreswechsel, Stunden, Bestand, Einzeltag, Bundesland und Schalter OK');
