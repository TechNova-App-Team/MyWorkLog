// BBiG-Live-Scanner: Reihenfolge nach Schweregrad, Anzeige in eigener
// Schreibweise, Zähler. Lädt die echte Datei in jsdom.
// Aufruf: node tools/bbig-scanner.test.mjs
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const datei = n => readFileSync(new URL('../components/bbig-scanner/' + n + '.js', import.meta.url), 'utf8');
// Im Browser laedt bbig-scanner.js die beiden anderen selbst nach, jsdom fuehrt sie hier vorab aus.
const KERN = datei('bbig-verstehen') + '\n;\n' + datei('bbig-hinweise'), SRC = datei('bbig-scanner');

// Tipp-Pausen laufen in der Seite und im Test fuenfmal so schnell: gleiche Reihenfolge, 4 statt 19 Sekunden.
const TEMPO = 5;
const schnell = win => { const echt = win.setTimeout.bind(win); win.setTimeout = (f, ms, ...a) => echt(f, (ms || 0) / TEMPO, ...a); };
const pause = ms => new Promise(r => setTimeout(r, ms / TEMPO));

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  ok  ' + msg); } else { fail++; console.log('  FAIL ' + msg); } };

// Der Scanner hängt sich per DOMContentLoaded an (readyState ist direkt nach
// dem Konstruktor noch "loading") — vorher getippter Text kommt nie an.
async function setup(lang, ohneKern) {
    const dom = new JSDOM(`<!doctype html><html lang="${lang}"><body><textarea id="inpNotes"></textarea></body></html>`,
        { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://myworklog.de/' });
    schnell(dom.window);
    if (!ohneKern) dom.window.eval(KERN);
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
    await pause(260);   // Debounce 200 ms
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
    ok(marks.includes('Überfordert'), 'Treffer in eigener Schreibweise (Umlaut, Großbuchstabe): ' + marks.join(' | '));
    ok(!marks.some(m => /ueberfordert/.test(m)), 'keine normalisierte Form (ue statt ü) in der Anzeige');

    ok(alerts.every(a => a.querySelector('.bbig-alert__title').textContent.trim().length > 0), 'jeder Hinweis zeigt den Regeltitel');
    ok(!/\p{Extended_Pictographic}/u.test(sc.innerHTML), 'keine Emojis im Markup');

    const badge = sc.querySelector('.bbig-scanner__badge');
    ok(badge.textContent === alerts.length + ' Hinweise', 'Zähler stimmt: ' + badge.textContent);
    // onclick-Attribute laufen in jsdom (runScripts: outside-only) nicht — Handler direkt rufen.
    alerts[0].querySelector('.bbig-alert__close').click();
    ok(badge.textContent === (alerts.length - 1) + ' Hinweise', 'Zähler zieht beim Ausblenden sofort nach: ' + badge.textContent);
}
{
    const win = await setup('en');
    const sc = await scan(win, '11 Stunden ohne Pause');
    ok(/notes?$/.test(sc.querySelector('.bbig-scanner__badge').textContent), 'EN: Zähler englisch');
    ok(/^Reads along on your device only/.test(sc.querySelector('.bbig-scanner__status-text').textContent), 'EN: Fußzeile englisch');
}

console.log('Feiertag, Samstag, Sonntag: frei ist kein Verstoß');
{
    const win = await setup('de');
    const ids = async s => visible(await scan(win, s)).map(a => a.dataset.ruleId);
    for (const s of ['Feiertag (Neujahr): keine Tätigkeiten', 'Freitag, 01.01.: Feiertag (Neujahr): keine Tätigkeiten', 'Neujahr', 'Feiertag', 'Am Karfreitag frei', 'Samstag war frei',
        'Inventur vor Weihnachten vorbereitet', 'Nach Neujahr wieder gearbeitet', 'Gearbeitet bis Weihnachten', 'Grußkarten zu Weihnachten gestaltet', 'An Silvester früher Schluss']) {
        const i = await ids(s);
        ok(!i.some(x => ['feiertag', 'wochenende'].includes(x)), 'kein Hinweis: ' + s + (i.length ? ' [' + i + ']' : ''));
    }
    for (const [s, id] of [['Am Feiertag gearbeitet', 'feiertag'], ['Karfreitag im Betrieb Regale gebaut', 'feiertag'], ['Feiertagsdienst im Lager', 'feiertag'], ['Notdienst an Neujahr', 'feiertag'],
        ['An Allerheiligen nicht frei bekommen', 'feiertag'], ['Am Tag der Deutschen Einheit Kunden beliefert', 'feiertag'], ['Samstag Inventur', 'wochenende'], ['Sonntag Messeaufbau', 'wochenende']]) {
        ok((await ids(s)).includes(id), 'Hinweis: ' + s);
    }
    ok((await ids('Montag frei\nSamstag Inventur')).includes('wochenende'), '„frei“ in einer anderen Zeile entschuldigt nichts');
}

console.log('Berichtsheft: Tag und Wort');
{
    const lies = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
    const w = new JSDOM(lies('pages/berichtsheft/index.html'), { runScripts: 'outside-only', url: 'https://myworklog.de/berichtsheft/', pretendToBeVisual: true }).window;
    schnell(w);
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
        .map(d => 'Assets/js/berichtsheft/' + d + '.js'), 'components/bbig-scanner/bbig-verstehen.js', 'components/bbig-scanner/bbig-hinweise.js', 'components/bbig-scanner/bbig-scanner.js'].map(lies).join('\n;\n')
        + ';var AIStudio = { init() {} }; showToast = function () {}; window.__b = c => eval(c);');
    if (w.document.readyState === 'loading') await new Promise(r => w.document.addEventListener('DOMContentLoaded', () => setTimeout(r, 20)));
    const $ = id => w.document.getElementById(id), warten = pause;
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
    ok(/^Gefunden: Montag, 28\.12\.? Überfordert$/.test(gefunden('psyche')), 'der Kasten nennt Tag und Wort: ' + gefunden('psyche'));
    ok(da()[0].querySelector('mark').getAttribute('translate') === 'no', 'das Wort des Nutzers wird auf /en/ nicht übersetzt');
    ok(tag(0).dataset.bbig === 'danger' && [1, 2, 3, 4].every(i => !tag(i).dataset.bbig), 'nur der Montag ist markiert');
    ok(farbig().join() === 'danger:Überfordert', 'genau das Wort ist im Text gefärbt: ' + farbig());
    ok($('daily_0').value.includes('**total Überfordert**') && !/mark|bbig/.test($('daily_0')._bt.feld.innerHTML), 'gespeicherter Text und Editor bleiben unberührt');

    await schreib(2, 'Überstunden gemacht, danach Klos geputzt');
    ok(tag(2).dataset.bbig === 'warning' && gefunden('ueberstunden').includes('Mittwoch') && gefunden('fremdarbeit').includes('Mittwoch'), 'zwei Hinweise am Mittwoch, der strengere gibt die Farbe');
    da().find(a => a.dataset.ruleId === 'fremdarbeit').querySelector('button.bbig-stelle__wort').click();
    ok(w.__hin && w.__hin.textContent.includes('Klos'), 'Klick auf das Wort springt zur Zeile');

    const a = da().find(x => x.dataset.ruleId === 'psyche');
    a.querySelector('.bbig-alert__close').click();
    ok(!tag(0).dataset.bbig && !farbig().some(x => /Überfordert/.test(x)), 'weggeklickt: Markierung an Tag und Wort geht mit');

    await schreib(4, 'Notdienst im Lager');
    ok(tag(4).dataset.bbig === 'warning' && /Freitag, 01\.01\.? Neujahr$/.test(gefunden('feiertag')), 'Arbeit am Feiertag wird erkannt, auch ohne das Wort: ' + gefunden('feiertag'));
    await schreib(4, 'Feiertag, ausgeschlafen und frei');
    ok(!gefunden('feiertag') && !tag(4).dataset.bbig, 'frei am Feiertag: kein Hinweis');

    $('reportWeek').value = '50';
    $('reportWeek').dispatchEvent(new w.Event('input', { bubbles: true })); $('reportWeek').dispatchEvent(new w.Event('change', { bubbles: true }));
    await warten(1500);   // Wochenwechsel laedt nach
    ok(/Mittwoch, 09\.12/.test(gefunden('ueberstunden')) && tag(2).dataset.bbig === 'warning', 'andere Woche: der Kasten nennt das neue Datum: ' + gefunden('ueberstunden'));
    ok(gefunden('psyche') !== '', 'und was in der alten Woche weggeklickt war, ist wieder da');

    w.__b(`setMode('weekly')`);
    $('reportActivities').value = 'Montag:\nDrucker eingerichtet\nMittwoch:\nKlos geputzt\n\nÜberstunden gemacht';
    $('reportActivities').dispatchEvent(new w.Event('input', { bubbles: true }));
    await warten(400);
    ok(gefunden('fremdarbeit') === 'Gefunden: Mittwoch Klos geputzt', 'Wochentext mit Tagen: Tag aus dem Text: ' + gefunden('fremdarbeit'));
    ok(gefunden('ueberstunden') === 'Gefunden: Überstunden', 'ohne Tag nur das Wort: ' + gefunden('ueberstunden'));
    ok(farbig().length === 2, 'beide Wörter im Text gefärbt: ' + farbig());

    console.log('Fragen, merken, mitzählen');
    w.__b("setMode('daily')");
    await warten(30);
    const leeren = async () => { for (const i of [0, 1, 2, 3, 4]) $('daily_' + i).value = ''; await schreib(0, ''); };
    const hin = id => da().find(x => x.dataset.ruleId === id), titel = id => hin(id) && hin(id).querySelector('.bbig-alert__title').textContent;
    await leeren();
    await schreib(0, 'adadad putzen , geschlagen ,  müll rausgebracht ,');
    ok(da().length === 2 && /geschlagen/.test(gefunden('gewalt')) && /putzen.*müll rausgebracht/.test(gefunden('fremdarbeit')), 'die Zeile aus der Meldung: ' + da().map(a => a.dataset.ruleId));
    ok(hin('gewalt').dataset.fassung === 'frage' && /\?$/.test(titel('gewalt')) && !hin('gewalt').querySelector('.bbig-alert__law'), 'nur „geschlagen“: es wird gefragt, nicht behauptet: ' + titel('gewalt'));
    hin('gewalt').querySelector('.bbig-ja').click();
    ok(hin('gewalt').dataset.fassung === 'normal' && titel('gewalt') === 'Gewalt im Betrieb' && !!hin('gewalt').querySelector('a[href="/schatten-berichtsheft/"][target="_blank"]'), '„Ja“ zeigt den vollen Hinweis samt Schatten-Berichtsheft');
    ok(!!hin('fremdarbeit').querySelector('a[href="/rechte-checker/putzen/"][target="_blank"]'), 'Link zum passenden Fall, in neuem Tab');

    await schreib(0, 'Teig geschlagen, geschlagen');
    if (hin('gewalt')) hin('gewalt').querySelector('.bbig-nein').click();
    ok(!hin('gewalt') && w.document.querySelector('.bbig-gemerkt') && /geschlagen/.test(w.localStorage.getItem('bbig_nein')), '„Nein“ blendet aus und merkt es sich');
    await schreib(0, 'Teig geschlagen, geschlagen ');
    ok(!hin('gewalt'), 'dieselbe Zeile bleibt still');
    await schreib(0, 'Chef hat mich geschlagen');
    ok(!!hin('gewalt'), 'eine andere Zeile mit Gewalt wird trotzdem gemeldet');
    hin('gewalt').querySelector('.bbig-nein').click();
    w.document.querySelector('.bbig-gemerkt button').click();
    ok(!!hin('gewalt') && !w.document.querySelector('.bbig-gemerkt'), 'Rückgängig holt den Hinweis zurück');
    w.localStorage.removeItem('bbig_nein');

    // Mitzählen: offen ist die Woche vom 07.12.2026 (KW 50)
    const woche = (dateFrom, tage) => ({ id: dateFrom, dateFrom, mode: 'daily', dailyActivities: tage, dailySchool: {} });
    const merk = l => w.localStorage.setItem('berichtsheft_reports', JSON.stringify(l));
    ok($('reportDateFrom').value === '2026-12-07', 'Vorbedingung: Woche ab 07.12.: ' + $('reportDateFrom').value);
    merk([woche('2025-12-01', { monday: 'Klos geputzt', tuesday: 'Klos geputzt', wednesday: 'Klos geputzt' })]);
    await leeren(); await schreib(0, 'Klos geputzt');
    ok(hin('fremdarbeit').dataset.fassung === 'normal' && hin('fremdarbeit').querySelector('.bbig-alert__oft').hidden, 'einmal putzen: leiser Hinweis, das Vorjahr zählt nicht mit');
    merk([woche('2026-11-30', { monday: 'Klos geputzt', tuesday: 'Hof gekehrt und Müll weggebracht' }), woche('2026-12-14', { monday: 'Klos geputzt' })]);
    await schreib(0, 'Klos geputzt ');
    ok(hin('fremdarbeit').dataset.fassung === 'oft' && /30\.11\. an 3 Tagen/.test(hin('fremdarbeit').textContent), 'dritter Tag in zwei Wochen: deutlicher, mit Zahl: ' + hin('fremdarbeit').querySelector('.bbig-alert__oft').textContent);
    ok(tag(0).dataset.bbig === 'warning', 'und der Tag wechselt mit');
    merk([]);
    await schreib(0, 'Werkstatt gefegt');
    ok(!hin('fremdarbeit') && !tag(0).dataset.bbig, 'Werkstatt gefegt: einmal ist normal');
    merk([woche('2026-11-30', { monday: 'Werkstatt gefegt', tuesday: 'Werkstatt gefegt', friday: 'Werkstatt gefegt' })]);
    await schreib(0, 'Werkstatt gefegt ');
    ok(!!hin('fremdarbeit'), 'am vierten Tag in zwei Wochen meldet er sich');
    merk([]);

    w.localStorage.setItem('pdf_personal_cfg', JSON.stringify({ beruf: 'Koch' }));
    await schreib(0, 'Küche geputzt, am Samstag Service');
    ok(da().length === 0, 'Koch: Putzen und Samstag gehören dazu: ' + da().map(a => a.dataset.ruleId));
    w.localStorage.removeItem('pdf_personal_cfg');

    await schreib(0, 'Chef hat mich angeschrien\nkeine Pause\nÜberstunden gemacht\nKlos geputzt');
    const zu = () => da().map(a => a.classList.contains('is-zu')).join();
    ok(da().length === 4 && zu() === 'false,false,true,true', 'vier Hinweise: zwei offen, zwei eingeklappt: ' + zu());
    ok(da()[3].querySelector('.bbig-alert__title').getAttribute('aria-expanded') === 'false' && /Klos/.test(da()[3].querySelector('.bbig-alert__keyword').textContent), 'eingeklappt bleibt die Fundstelle sichtbar');
    da()[3].querySelector('.bbig-alert__title').click();
    await schreib(0, 'Chef hat mich angeschrien\nkeine Pause\nÜberstunden gemacht\nKlos geputzt ');
    ok(zu() === 'false,false,true,false', 'von Hand geöffnet bleibt offen');

    const schule = tag(1).querySelector('.daily-school-input');
    schule.checked = true;
    await leeren(); await schreib(1, 'Mobbing, Abmahnung');
    ok(da().length === 0, 'Schultag: Unterrichtsthemen lösen nichts aus: ' + da().map(a => a.dataset.ruleId));
    await schreib(1, 'Mobbing, Abmahnung\nnach der Schule noch in den Betrieb');
    ok(da().map(a => a.dataset.ruleId).join() === 'schule', 'aber „nach der Schule noch in den Betrieb“: ' + da().map(a => a.dataset.ruleId));
    await schreib(1, 'Wurde geschlagen');
    ok(da().map(a => a.dataset.ruleId).join() === 'gewalt', 'Gewalt am Schultag geht nicht unter: ' + da().map(a => a.dataset.ruleId));
    await schreib(1, 'Mobbing');
    schule.checked = false;
    schule.dispatchEvent(new w.Event('change', { bubbles: true }));
    await warten(380);
    ok(da().map(a => a.dataset.ruleId).join() === 'mobbing', 'Schultag aus: der Hinweis kommt ohne Tippen');

    console.log('Frei, Beruf, Wochentexte');
    const kasten = $('bbigScannerBericht');
    await leeren(); await schreib(0, 'Gestern frei, Sonntag gearbeitet');
    ok(!!hin('wochenende'), '„frei“ gilt nur für seinen Satzteil');
    await schreib(0, 'Sonntag, frei');
    ok(!da().length, '„Sonntag, frei“ bleibt still');
    await schreib(0, 'Samstag frei, Sonntagsdienst');
    ok(!!hin('wochenende'), '„Samstag frei, Sonntagsdienst“ wird gemeldet');
    w.localStorage.setItem('pdf_personal_cfg', JSON.stringify({ beruf: 'Koch' }));
    await schreib(0, 'Bis 23 Uhr gearbeitet');
    ok(da().length === 1 && da()[0].dataset.ruleId === 'nachtarbeit-1' && /Ich bin schon 18/.test(da()[0].textContent) && tag(0).dataset.bbig === 'info', 'Koch bis 23 Uhr: leiser Hinweis auf die Grenzen unter 18: ' + da().map(a => a.dataset.ruleId));
    da()[0].querySelector('.bbig-nein').click();
    await schreib(0, 'Bis 22:30 Uhr gearbeitet');
    ok(!da().length, '„Ich bin schon 18“ gilt für alle Zeiten');
    w.localStorage.removeItem('bbig_nein'); w.localStorage.removeItem('pdf_personal_cfg');
    kasten.querySelector('.bbig-scanner__dismiss-all').click();
    merk([{ id: 'x', dateFrom: '2026-11-30', mode: 'weekly', activities: 'Montag: Klos geputzt\n\nDienstag: Klos geputzt' }]);
    await schreib(0, 'Klos geputzt');
    ok(/30\.11\. an 3 Tagen/.test(hin('fremdarbeit').textContent), 'Tage in einem alten Wochentext zählen einzeln');
    merk([{ id: 'x', dateFrom: '2026-11-30', mode: 'weekly', activities: 'Dienstag: Klos geputzt\n\nKlos geputzt' }]);
    await schreib(0, 'Klos geputzt  ');
    ok(/01\.12\. an 2 Tagen/.test(hin('fremdarbeit').textContent), 'einmal mit und einmal ohne Tag in derselben Woche: nicht doppelt gezählt: ' + hin('fremdarbeit').querySelector('.bbig-alert__oft').textContent);
    merk([{ id: 'x', dateFrom: '2026-11-30', mode: 'weekly', activities: 'Klos geputzt  \n\nUnterlagen kopiert eins' }]);
    await schreib(0, 'Klos geputzt ');
    ok(/Woche vom 30\.11\. an mindestens 2 Tagen/.test(hin('fremdarbeit').textContent), 'ohne Tagesangabe nennt er nur die Woche');
    merk([{ id: 'x', dateFrom: '2026-11-30', mode: 'weekly', activities: 'Akten geholt  \n\nUnterlagen kopiert eins' }]);
    await schreib(0, 'Klos geputzt');
    ok(hin('fremdarbeit').querySelector('.bbig-alert__oft').hidden, 'geänderter Text gleicher Länge wird neu gelesen');
    merk([]);

    console.log('Zweiter Vorfall, Rückgängig, Alle ausblenden');
    await leeren(); await schreib(3, 'geschlagen');
    hin('gewalt').querySelector('.bbig-ja').click();
    await schreib(2, 'Wurde geschlagen');
    const gew = () => da().filter(a => a.dataset.ruleId === 'gewalt');
    ok(gew().length === 2 && gew().some(a => a.dataset.fassung === 'frage' && /Mittwoch/.test(a.textContent)) && gew().some(a => a.dataset.fassung === 'normal' && /Donnerstag/.test(a.textContent)), '„Ja“ am Donnerstag beantwortet nicht den Mittwoch');
    gew().find(a => a.dataset.fassung === 'normal').querySelector('.bbig-alert__close').click();
    await schreib(1, 'Chef hat mich geschlagen');
    ok(gew().some(a => /Dienstag/.test(a.textContent)) && !gew().some(a => /Donnerstag/.test(a.textContent)), 'ausgeblendet ist nur der eine Vorfall, ein neuer wird gemeldet');
    await leeren(); await schreib(1, 'getreten');
    if (hin('gewalt')) hin('gewalt').querySelector('.bbig-alert__close').click();
    await schreib(1, 'Chef hat mich getreten');
    ok(!!hin('gewalt'), 'eine Frage wegklicken verdeckt nicht, was danach klar dasteht');
    await leeren(); await schreib(0, 'Klos geputzt');
    hin('fremdarbeit').querySelector('.bbig-nein').click();
    w.localStorage.setItem('bbig_nein', JSON.stringify(JSON.parse(w.localStorage.getItem('bbig_nein')).concat('pause|von woanders')));
    await schreib(0, 'Klos geputzt und Kabel gezogen');
    ok(!da().length && kasten.classList.contains('bbig-scanner--active') && kasten.querySelector('.bbig-gemerkt button'), 'Rückgängig bleibt beim Weitertippen stehen, auch ohne weiteren Hinweis');
    kasten.querySelector('.bbig-gemerkt button').click();
    ok(!!hin('fremdarbeit') && w.localStorage.getItem('bbig_nein') === '["pause|von woanders"]', 'und nimmt nur die eigene Ausnahme zurück');
    w.localStorage.removeItem('bbig_nein');
    await leeren(); await schreib(0, 'Klos geputzt'); await warten(250);
    kasten.querySelector('.bbig-scanner__dismiss-all').click();
    $('daily_1').value = 'Überstunden gemacht'; $('daily_1').dispatchEvent(new w.Event('input', { bubbles: true }));
    await warten(750);
    ok(da().map(a => a.dataset.ruleId).join() === 'ueberstunden' && /^1 /.test(kasten.querySelector('.bbig-scanner__badge').textContent), 'nach „Alle ausblenden“ bleibt ein neuer Hinweis stehen: ' + da().map(a => a.dataset.ruleId));
    const setItem = w.Storage.prototype.setItem;
    w.Storage.prototype.setItem = () => { throw new Error('voll'); };
    hin('ueberstunden').querySelector('.bbig-nein').click();
    await schreib(1, 'Überstunden gemacht ');
    ok(!hin('ueberstunden'), 'Speicher voll: „Stimmt nicht“ gilt bis zum Neuladen');
    w.Storage.prototype.setItem = setItem;
    kasten.querySelector('.bbig-gemerkt button').click();
}

console.log('Nachladen');
{
    const win = await setup('de', true), d = win.document;
    const src = () => [...d.querySelectorAll('script[src]')].map(s => s.getAttribute('src'));
    await scan(win, 'Überstunden');
    ok(src().length === 2 && src().every(x => /^\/components\/bbig-scanner\/bbig-(verstehen|hinweise)\.js\?v=[0-9a-f]{10}$/.test(x)), 'beide Dateien werden mit Inhalts-Stempel geholt: ' + src());
    ok(d.getElementById('bbigScannerDash') && !d.querySelector('.bbig-alert'), 'bis dahin kein Hinweis und kein Fehler');
    d.querySelectorAll('script[src]').forEach(s => s.onerror());
    await scan(win, 'Überstunden gemacht');
    ok(src().length === 2, 'nach einem Fehlschlag (offline) versucht er es beim Tippen erneut');
    win.eval(KERN);
    d.querySelectorAll('script[src]').forEach(s => s.onload());
    await pause(30);
    ok(d.querySelectorAll('.bbig-alert').length === 1, 'danach steht der Hinweis ohne weiteres Tippen da');
    ok(!d.querySelector('.bbig-alert__privat'), 'in der App kein Verweis aufs Schatten-Berichtsheft (die Notiz liest niemand mit)');
}

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail || pass === 0 ? 1 : 0);
