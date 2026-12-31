// BBiG-Live-Scanner: Reihenfolge nach Schweregrad, Anzeige in eigener
// Schreibweise, Zähler. Lädt die echte Datei in jsdom.
// Aufruf: node tools/bbig-scanner.test.mjs
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const SRC = readFileSync(new URL('../components/bbig-scanner/bbig-scanner.js', import.meta.url), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  ok  ' + msg); } else { fail++; console.log('  FAIL ' + msg); } };

// Der Scanner hängt sich per DOMContentLoaded an (readyState ist direkt nach
// dem Konstruktor noch "loading") — vorher getippter Text kommt nie an.
async function setup(lang) {
    const dom = new JSDOM(`<!doctype html><html lang="${lang}"><body><textarea id="inpNotes"></textarea></body></html>`,
        { runScripts: 'outside-only', pretendToBeVisual: true });
    dom.window.eval(SRC);
    if (dom.window.document.readyState === 'loading') {
        await new Promise(r => dom.window.document.addEventListener('DOMContentLoaded', r));
    }
    return dom.window;
}

async function scan(win, text) {
    const n = win.document.getElementById('inpNotes');
    n.value = text;
    n.dispatchEvent(new win.Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 260));   // Debounce 200 ms
    return win.document.getElementById('bbigScannerDash');
}

// Sichtbare Reihenfolge = style.order, nicht DOM-Reihenfolge.
const visible = sc => [...sc.querySelectorAll('.bbig-alert:not(.is-leaving)')]
    .sort((a, b) => Number(a.style.order) - Number(b.style.order));

console.log('BBiG-Scanner');
{
    const win = await setup('de');
    const sc = await scan(win, 'Heute war ich total Überfordert, 11 Stunden ohne Pause, Berichtsheft zuhause.');
    const alerts = visible(sc);
    const sev = alerts.map(a => a.className.match(/bbig-alert--(\w+)/)[1]);

    ok(alerts.length >= 3, 'es gibt überhaupt mehrere Treffer (' + alerts.length + ')');
    ok(sev.includes('danger') && sev.includes('info'), 'Treffer beider Schweregrade vorhanden');
    // Bis v8.0.3: SEVERITY_RANK[x] || 9 machte aus danger (Rang 0) eine 9.
    const firstInfo = sev.indexOf('info'), lastDanger = sev.lastIndexOf('danger');
    ok(lastDanger < firstInfo, 'alle "danger" stehen vor jedem "info": ' + sev.join(','));

    const marks = alerts.map(a => a.querySelector('mark').textContent);
    ok(marks.includes('total Überfordert'), 'Treffer in eigener Schreibweise (Umlaut, Großbuchstabe): ' + marks.join(' | '));
    ok(!marks.some(m => /ueberfordert/.test(m)), 'keine normalisierte Form (ue statt ü) in der Anzeige');

    ok(alerts.every(a => a.querySelector('.bbig-alert__title').textContent.trim().length > 0), 'jeder Hinweis zeigt den Regeltitel');
    ok(!/\p{Extended_Pictographic}/u.test(sc.innerHTML), 'keine Emojis im Markup');

    const badge = sc.querySelector('.bbig-scanner__badge');
    ok(badge.textContent === alerts.length + ' Hinweise', 'Zähler stimmt: ' + badge.textContent);
    // onclick-Attribute laufen in jsdom (runScripts: outside-only) nicht — Handler direkt rufen.
    win.bbigDismissRule('bbigScannerDash', alerts[0].dataset.ruleId, alerts[0]);
    ok(badge.textContent === (alerts.length - 1) + ' Hinweise', 'Zähler zieht beim Ausblenden sofort nach: ' + badge.textContent);
}
{
    const win = await setup('en');
    const sc = await scan(win, '11 Stunden ohne Pause');
    ok(/notes?$/.test(sc.querySelector('.bbig-scanner__badge').textContent), 'EN: Zähler englisch');
    ok(/^Checks your text/.test(sc.querySelector('.bbig-scanner__status-text').textContent), 'EN: Fußzeile englisch');
}

console.log('Feiertag, Samstag, Sonntag: frei ist kein Verstoß');
{
    const win = await setup('de');
    const ids = async s => visible(await scan(win, s)).map(a => a.dataset.ruleId);
    for (const s of ['Feiertag (Neujahr): keine Tätigkeiten', 'Freitag, 01.01.: Feiertag (Neujahr): keine Tätigkeiten', 'Neujahr', 'Feiertag', 'Am Karfreitag frei', 'Samstag war frei',
        'Inventur vor Weihnachten vorbereitet', 'Nach Neujahr wieder gearbeitet', 'Gearbeitet bis Weihnachten', 'Grußkarten zu Weihnachten gestaltet', 'An Silvester früher Schluss']) {
        const i = await ids(s);
        ok(!i.some(x => ['feiertag', 'saturday', 'sunday'].includes(x)), 'kein Hinweis: ' + s + (i.length ? ' [' + i + ']' : ''));
    }
    for (const [s, id] of [['Am Feiertag gearbeitet', 'feiertag'], ['Karfreitag im Betrieb Regale gebaut', 'feiertag'], ['Feiertagsdienst im Lager', 'feiertag'], ['Notdienst an Neujahr', 'feiertag'],
        ['An Allerheiligen nicht frei bekommen', 'feiertag'], ['Am Tag der Deutschen Einheit Kunden beliefert', 'feiertag'], ['Samstag Inventur', 'saturday'], ['Sonntag Messeaufbau', 'sunday']]) {
        ok((await ids(s)).includes(id), 'Hinweis: ' + s);
    }
    ok((await ids('Montag frei\nSamstag Inventur')).includes('saturday'), '„frei“ in einer anderen Zeile entschuldigt nichts');
}

console.log('Berichtsheft: Tag und Wort');
{
    const lies = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
    const w = new JSDOM(lies('pages/berichtsheft/index.html'), { runScripts: 'outside-only', url: 'https://myworklog.de/berichtsheft/', pretendToBeVisual: true }).window;
    const Echt = w.Date;
    w.Date = class extends Echt { constructor(...a) { super(...(a.length ? a : ['2026-12-31T12:00:00'])); } static now() { return new Echt('2026-12-31T12:00:00').getTime(); } };
    w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
    w.scrollTo = () => {};
    w.HTMLElement.prototype.scrollIntoView = function () { w.__hin = this; };
    w.BHB2B = { angemeldet: () => false, client: async () => null };
    w.CSS = { highlights: new Map() };
    w.Highlight = class extends w.Set {};
    w.console.error = () => {}; w.console.warn = () => {};
    w.localStorage.setItem('berichtsheft_mode', 'daily');
    w.eval(['Assets/js/feiertage.js', ...['bh-basis', 'bh-text', 'bh-editor', 'bh-uebersicht', 'bh-freigabe', 'bh-papier', 'bh-bericht', 'bh-zeiterfassung', 'bh-ui-helfer', 'bh-tagesmodus', 'bh-start']
        .map(d => 'Assets/js/berichtsheft/' + d + '.js'), 'components/bbig-scanner/bbig-scanner.js'].map(lies).join('\n;\n')
        + ';var AIStudio = { init() {} }; showToast = function () {}; window.__b = c => eval(c);');
    if (w.document.readyState === 'loading') await new Promise(r => w.document.addEventListener('DOMContentLoaded', () => setTimeout(r, 20)));
    const $ = id => w.document.getElementById(id), warten = ms => new Promise(r => setTimeout(r, ms));
    w.initBbigBerichtsheft();
    w.__b(`openNewReportModal(); setMode('daily')`);
    await warten(30);
    const tag = i => $('daily_' + i).closest('.daily-day-block');
    const schreib = async (i, s) => { const f = $('daily_' + i); f.value = s; f.dispatchEvent(new w.Event('input', { bubbles: true })); await warten(380); };
    const da = () => { const s = $('bbigScannerBericht'); return s && s.classList.contains('bbig-scanner--active') ? visible(s) : []; };
    const gefunden = id => { const a = da().find(x => x.dataset.ruleId === id); return a ? a.querySelector('.bbig-alert__keyword').textContent.replace(/\s+/g, ' ').trim() : ''; };
    const farbig = () => ['danger', 'warning', 'info'].flatMap(s => [...(w.CSS.highlights.get('bbig-' + s) || [])].map(r => s + ':' + r.toString()));

    ok(!!$('daily_0')._bt, 'Vorbedingung: der Editor liegt über dem Feld');
    ok(/Feiertag \(Neujahr\)/.test($('daily_4').value), 'Vorbedingung: Neujahr ist eingetragen', $('daily_4').value);
    await schreib(0, 'Drucker eingerichtet');
    ok(da().length === 0, 'der selbst eingetragene Feiertag löst nichts aus: ' + da().map(a => a.dataset.ruleId));

    await schreib(0, 'Drucker eingerichtet\n- **total Überfordert** mit dem Ticket');
    ok(/^Gefunden: Montag, 28\.12\.? total Überfordert$/.test(gefunden('stress-burnout')), 'der Kasten nennt Tag und Wort: ' + gefunden('stress-burnout'));
    ok(da()[0].querySelector('mark').getAttribute('translate') === 'no', 'das Wort des Nutzers wird auf /en/ nicht übersetzt');
    ok(tag(0).dataset.bbig === 'danger' && [1, 2, 3, 4].every(i => !tag(i).dataset.bbig), 'nur der Montag ist markiert');
    ok(farbig().join() === 'danger:total Überfordert', 'genau das Wort ist im Text gefärbt: ' + farbig());
    ok($('daily_0').value.includes('**total Überfordert**') && !/mark|bbig/.test($('daily_0')._bt.feld.innerHTML), 'gespeicherter Text und Editor bleiben unberührt');

    await schreib(2, 'Überstunden gemacht, danach Werkstatt gefegt');
    ok(tag(2).dataset.bbig === 'danger' && gefunden('ueberstunden').includes('Mittwoch') && gefunden('putzen').includes('Mittwoch'), 'zwei Hinweise am Mittwoch, der strengere gibt die Farbe');
    da().find(a => a.dataset.ruleId === 'putzen').querySelector('button.bbig-stelle__wort').click();
    ok(w.__hin && w.__hin.textContent.includes('gefegt'), 'Klick auf das Wort springt zur Zeile');

    const a = da().find(x => x.dataset.ruleId === 'stress-burnout');
    w.bbigDismissRule('bbigScannerBericht', 'stress-burnout', a);
    ok(!tag(0).dataset.bbig && !farbig().some(x => /Überfordert/.test(x)), 'weggeklickt: Markierung an Tag und Wort geht mit');

    await schreib(4, 'Notdienst im Lager');
    ok(tag(4).dataset.bbig === 'danger' && /Freitag, 01\.01\.? Neujahr$/.test(gefunden('feiertag')), 'Arbeit am Feiertag wird erkannt, auch ohne das Wort: ' + gefunden('feiertag'));
    await schreib(4, 'Feiertag, ausgeschlafen und frei');
    ok(!gefunden('feiertag') && !tag(4).dataset.bbig, 'frei am Feiertag: kein Hinweis');

    $('reportWeek').value = '50';
    $('reportWeek').dispatchEvent(new w.Event('input', { bubbles: true })); $('reportWeek').dispatchEvent(new w.Event('change', { bubbles: true }));
    await warten(420);
    ok(/Mittwoch, 09\.12/.test(gefunden('ueberstunden')) && tag(2).dataset.bbig === 'danger', 'andere Woche: der Kasten nennt das neue Datum: ' + gefunden('ueberstunden'));
    ok(gefunden('stress-burnout') !== '', 'und was in der alten Woche weggeklickt war, ist wieder da');

    w.__b(`setMode('weekly')`);
    $('reportActivities').value = 'Montag:\nDrucker eingerichtet\nMittwoch:\nWerkstatt gefegt\n\nÜberstunden gemacht';
    $('reportActivities').dispatchEvent(new w.Event('input', { bubbles: true }));
    await warten(400);
    ok(gefunden('putzen') === 'Gefunden: Mittwoch Werkstatt gefegt', 'Wochentext mit Tagen: Tag aus dem Text: ' + gefunden('putzen'));
    ok(gefunden('ueberstunden') === 'Gefunden: Überstunden', 'ohne Tag nur das Wort: ' + gefunden('ueberstunden'));
    ok(farbig().length === 2, 'beide Wörter im Text gefärbt: ' + farbig());
}

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail || pass === 0 ? 1 : 0);
