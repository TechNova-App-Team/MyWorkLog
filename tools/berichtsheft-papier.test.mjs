#!/usr/bin/env node
// ═══ TEST: Papiermodus und Feiertage im Berichtsheft ═══
//   node tools/berichtsheft-papier.test.mjs
//
// Zusagen, die hier gehalten werden: ein Häkchen des Azubis sieht nirgends aus wie eine Freigabe des
// Ausbilders; mit verbundenem Betrieb gibt es die Papieraktion nicht; „alle abhaken“ und „drucken“
// treffen genau die wartenden Wochen; ein Feiertag überschreibt nie etwas Eigenes.
// Echtes Seiten-Markup, echte Skripte. Attrappen: Toast, Konfetti, Rückfrage, Betriebs-Abgleich.
import { existsSync, readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

let gut = 0, schlecht = 0;
const gruppe = (t) => console.log('\n▶ ' + t);
const ok = (b, name, detail) => {
    if (b) { gut++; console.log('  ok    ' + name); }
    else { schlecht++; console.log('  FEHLT ' + name + (detail !== undefined ? '\n        ' + JSON.stringify(detail) : '')); }
};
const lies = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
const HTML = lies('pages/berichtsheft/index.html');
const SKRIPTE = [lies('Assets/js/feiertage.js'), ...['bh-basis.js', 'bh-text.js', 'bh-uebersicht.js', 'bh-freigabe.js', 'bh-papier.js', 'bh-bericht.js',
    'bh-zeiterfassung.js', 'bh-ui-helfer.js', 'bh-tagesmodus.js', 'bh-start.js', 'bh-pdf-modal.js', 'bh-pdf-export.js', 'bh-b2b.js'].map(d => lies('Assets/js/berichtsheft/' + d))].join('\n;\n');

const W = (id, week, von, bis, mehr) => Object.assign({ id, year: 1, week, dateFrom: von, dateTo: bis, department: 'IT', activities: 'Drucker eingerichtet und getestet',
    mode: 'weekly', dailyActivities: null, instruction: '', school: '', hours: 40, status: 'complete' }, mehr);
const frei = (mehr) => Object.assign({ state: 'approved', by: 'Herr Muster', at: '2026-10-05T10:00:00Z' }, mehr);
const HEFT = () => [
    W('fertig1', 40, '2026-09-28', '2026-10-02'), W('fertig2', 41, '2026-10-05', '2026-10-09'),
    W('entwurf', 42, '2026-10-12', '2026-10-16', { status: 'incomplete' }),
    W('leer', 43, '2026-10-19', '2026-10-23', { status: 'incomplete', activities: '' }),
    W('digital', 44, '2026-10-26', '2026-10-30', { status: 'signed', approval: frei() }),
    W('zurueck', 45, '2026-11-02', '2026-11-06', { approval: { state: 'rejected', by: 'Herr Muster', note: 'Mittwoch fehlt' } }),
    W('ungueltig', 46, '2026-11-09', '2026-11-13', { approval: frei({ sigStatus: 'ungueltig' }) }),
    W('ihk', 47, '2026-11-16', '2026-11-20', { status: 'signed', ihkSigned: true, source: 'ihk-import' }),
];

// onclick-Attribute führt jsdom hier nicht aus (outside-only), deshalb klick().
async function seite({ wochen = HEFT(), app, speicher = {}, jetzt = '2026-12-09T12:00:00', lang = 'de' } = {}) {
    const w = new JSDOM(HTML, { runScripts: 'outside-only', url: 'https://myworklog.de/berichtsheft/', pretendToBeVisual: true }).window;
    w.document.documentElement.lang = lang;
    const Echt = w.Date;
    w.Date = class extends Echt { constructor(...a) { super(...(a.length ? a : [jetzt])); } static now() { return new Echt(jetzt).getTime(); } };
    w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
    w.scrollTo = () => {};
    w.BHB2B = { angemeldet: () => false, client: async () => null };
    w.localStorage.setItem('berichtsheft_reports', JSON.stringify(wochen));
    w.localStorage.setItem('pdf_personal_cfg', JSON.stringify({ name: 'Alex Azubi', ausbilder: 'Herr Muster' }));
    if (app) w.localStorage.setItem('tg_pro_data', JSON.stringify(app));
    for (const k in speicher) w.localStorage.setItem(k, speicher[k]);
    const log = { toasts: [], abgleich: [], pdf: [], fragen: [], antwort: true };
    w.__log = log;
    w.mwlConfirm = async (o) => { log.fragen.push(o); return log.antwort; };
    w.mwlAlert = async () => {};
    w.console.error = () => {}; w.console.warn = () => {};
    w.eval(SKRIPTE + `
;showToast = function (text, art, knopf) { __log.toasts.push({ text, art, knopf }); };
launchConfetti = function () {};
openPDFModal = function (id, ids) { __log.pdf.push([id, ids]); };
window.b2bOnReportSaved = function (r) { __log.abgleich.push(r.id + ':' + r.status); };
var AIStudio = { init() {} };
window.__b = function (c) { return eval(c); };`);
    await new Promise(fertig => w.addEventListener('load', fertig));
    const s = {
        w, log, b: w.__b, $: (id) => w.document.getElementById(id),
        r: (id) => w.__b('reports').find(x => x.id === id),
        platte: () => JSON.parse(w.localStorage.getItem('berichtsheft_reports')),
        zeile: (id) => w.document.querySelector(`.report-item[data-id="${id}"]`),
        knoepfe: (id) => [...s.zeile(id).querySelectorAll('.report-actions button')].map(b => b.title),
        klick: (el) => w.__b(el.getAttribute('onclick')),
        eingabe(id, wert, art = 'input') { const el = s.$(id); el.value = wert; el.dispatchEvent(new w.Event(art, { bubbles: true })); },
    };
    return s;
}
const warten = () => new Promise(r => setTimeout(r, 70));

gruppe('Ohne Papiermodus bleibt die Liste, wie sie war');
{
    const s = await seite();
    ok(s.knoepfe('fertig1')[0] === 'Freigabe durch Ausbilder', 'fertige Woche: Freigabe-Link', s.knoepfe('fertig1'));
    ok(s.knoepfe('entwurf')[0] === 'Als fertig markieren' && s.knoepfe('entwurf').length === 6, 'Entwurf: dazu „Als fertig markieren“', s.knoepfe('entwurf'));
    ok(!s.knoepfe('leer').includes('Als fertig markieren'), 'leere Woche lässt sich nicht als fertig markieren');
    s.b(`bhFertigMarkieren(['entwurf', 'leer'])`);
    ok(s.r('entwurf').status === 'complete' && s.r('leer').status === 'incomplete', 'mehrere: nur die Woche mit Text wird fertig');
    ok(/1 ohne Text übersprungen/.test(s.log.toasts.at(-1).text), 'und die Meldung sagt das', s.log.toasts.at(-1).text);
}

gruppe('Der Zettel in der Bühne: online oder auf Papier');
{
    const s = await seite();
    ok(s.$('hfPapier').parentElement.matches('.hf-buehne') && s.$('hfPapier').previousElementSibling.matches('.hf-links'), 'liegt in der Bühne gleich nach den Kacheln, nicht erst bei der Wochenliste');
    const zettel = s.$('hfPapier'), tun = () => [...zettel.querySelectorAll('[data-tut]')].map(b => b.dataset.tut).join();
    const wahl = () => [...zettel.querySelectorAll('.bh-wahl button')].map(b => b.getAttribute('aria-pressed')).join();
    ok(!zettel.hidden && /^2 Wochen warten auf Unterschrift/.test(zettel.textContent), 'steht da, sobald fertige Wochen warten, ohne dass jemand etwas eingestellt hat', zettel.textContent);
    ok(wahl() === 'true,false' && tun() === 'link', 'Vorgabe online mit „Link schicken“', [wahl(), tun()]);
    const hinweis = () => zettel.querySelector('.hf-papier-fuss p').textContent;
    ok(zettel.classList.contains('ist-offen') && /jederzeit oben unter „Betrieb“/.test(hinweis()), 'noch nichts gewählt: mit Schriftzug, und er sagt, wo man später umstellt', hinweis());

    s.b(`openFreigabeModalFuer = function (ids) { __log.pdf.push(['link', ids]); }`);
    const knopf = zettel.querySelectorAll('.bh-wahl button')[1];
    s.klick(knopf);
    ok(s.b('bhPapier()') && wahl() === 'false,true' && tun() === 'drucken,abhaken', 'ein Klick stellt auf Papier um', [wahl(), tun()]);
    ok(!zettel.hidden && /^Umgestellt\..*jederzeit.*„Betrieb“/.test(hinweis()), 'er bestätigt das und bleibt bis zum X liegen', hinweis());
    ok(zettel.contains(knopf), 'der Umschalter bleibt dabei stehen (Fokus, Bewegung)');
    ok(!s.log.toasts.length && !zettel.classList.contains('ist-offen'), 'keine Meldung obendrauf, der Schriftzug ruht', s.log.toasts);
    s.klick(zettel.querySelectorAll('.bh-wahl button')[0]);
    ok(!s.b('bhPapier()') && tun() === 'link' && s.w.localStorage.getItem('bh_abgabe') === 'online', 'und wieder zurück');
    s.klick(zettel.querySelector('[data-tut="link"]'));
    ok(JSON.stringify(s.log.pdf) === '[["link",["fertig1","fertig2"]]]', '„Link schicken“ wählt genau die wartenden Wochen vor', s.log.pdf);

    const neu = await seite();
    neu.b(`openFreigabeModalFuer = function () {}`);
    neu.klick(neu.$('hfPapier').querySelector('[data-tut="link"]'));
    ok(neu.w.localStorage.getItem('bh_abgabe') === 'online' && !neu.$('hfPapier').classList.contains('ist-offen'), 'wer den Link nimmt, hat sich für online entschieden');

    const leer = await seite({ wochen: HEFT().filter(r => r.status !== 'complete' || r.approval) });
    ok(leer.$('hfPapier').hidden, 'wartet nichts, liegt kein Zettel da');
    for (const wert of ['papier', 'online']) {
        const wieder = await seite({ speicher: { bh_abgabe: wert } });
        ok(wieder.$('hfPapier').hidden, 'einmal gewählt (' + wert + '): beim nächsten Besuch kommt er nicht wieder, auch wenn Wochen warten');
    }

    const x = (s) => s.klick(s.$('hfPapier').querySelector('.hf-papier-x'));
    const zu = await seite();
    zu.klick(zu.$('hfPapier').querySelectorAll('.bh-wahl button')[1]);
    x(zu);
    ok(zu.$('hfPapier').hidden && zu.b('bhPapier()'), 'auf Papier gestellt, X: weg, und es bleibt bei Papier');
    zu.b(`bhFertigMarkieren(['entwurf'])`);
    ok(zu.$('hfPapier').hidden, 'auch die nächste fertige Woche holt ihn nicht zurück');
    const ohne = await seite();
    x(ohne);
    ok(ohne.$('hfPapier').hidden && ohne.w.localStorage.getItem('bh_abgabe') === 'online', 'ohne Wahl geschlossen: bleibt online und kommt nicht wieder');
    const ab = await seite();
    ab.klick(ab.$('hfPapier').querySelectorAll('.bh-wahl button')[1]);
    ab.klick(ab.$('hfPapier').querySelector('[data-tut="abhaken"]'));
    ab.b(`bhFertigMarkieren(['entwurf'])`);
    ok(ab.$('hfPapier').hidden, 'alles abgehakt: erledigt, die nächste Woche bringt keinen neuen Zettel');
    const en = await seite({ lang: 'en' });
    ok(/Your company signs/.test(en.$('hfPapier').textContent) && !/Betrieb|Unterschrift|Papier/.test(en.$('hfPapier').textContent), 'englisch ohne deutsche Reste', en.$('hfPapier').textContent);
}

gruppe('Derselbe Umschalter im Menü „Betrieb“');
{
    const ui = lies('Assets/js/berichtsheft/bh-b2b-ui.js');
    ok((ui.match(/wahl\(\) \+/g) || []).length === 3, 'in allen drei Ansichten ohne Betrieb', (ui.match(/wahl\(\) \+/g) || []).length);
    const s = await seite();
    ok(/id="b2bPapier"[\s\S]{0,600}bhPapierMenue\(\)/.test(ui), 'die Papier-Ansicht hat den Platz für wartende Wochen und füllt ihn');
    s.w.document.body.insertAdjacentHTML('beforeend', '<div id="b2bPapier"></div>');
    s.b('bhPapierSetzen(true, "betrieb")');
    const menue = s.$('b2bPapier'), tun = (was) => menue.querySelector(`[data-tut="${was}"]`);
    ok(!s.log.toasts.length && s.$('hfPapier').hidden, 'dort beantwortet: keine Meldung, und der Zettel ist erledigt', s.log.toasts);
    ok(/^2 Wochen warten auf Unterschrift/.test(menue.textContent), 'dafür steht im Menü, was wartet', menue.textContent);
    s.klick(tun('drucken'));
    ok(JSON.stringify(s.log.pdf) === '[[null,["fertig1","fertig2"]]]', 'von dort drucken', s.log.pdf);
    s.klick(tun('abhaken'));
    ok(s.r('fertig1').status === 'signed' && s.r('fertig2').status === 'signed' && !tun('abhaken') && /keine fertige Woche/.test(menue.textContent), 'von dort abhaken, danach steht da, dass nichts wartet', menue.textContent);
    const dialog = await seite();
    dialog.b('bhPapierSetzen(true)');
    ok(/oben unter „Betrieb“/.test((dialog.log.toasts.at(-1) || {}).text) && dialog.$('hfPapier').hidden, 'im Freigabe-Dialog umgestellt: eine Meldung sagt, wo es weitergeht', dialog.log.toasts);
}

gruppe('Papiermodus: drucken und abhaken');
{
    const s = await seite();
    s.b('bhPapierSetzen(true, "leiste")');
    ok(/^2 Wochen warten auf Unterschrift/.test(s.$('hfPapier').textContent), 'zwei Wochen warten, die zurückgegebene und die ungültige nicht', s.$('hfPapier').textContent);
    ok(s.knoepfe('fertig1')[0] === 'Als unterschrieben abhaken' && !s.knoepfe('fertig1').includes('Freigabe durch Ausbilder'), 'Stift statt Freigabe-Link', s.knoepfe('fertig1'));
    ok(!s.knoepfe('zurueck').includes('Als unterschrieben abhaken') && !s.knoepfe('ungueltig').includes('Als unterschrieben abhaken'), 'zurückgegebene und ungültige Woche: kein Stift');
    s.b('bhPapierDrucken()');
    ok(JSON.stringify(s.log.pdf) === '[[null,["fertig1","fertig2"]]]', 'gedruckt werden genau diese zwei', s.log.pdf);

    s.klick(s.$('hfPapier').querySelector('[data-tut="abhaken"]'));
    ok(s.r('fertig1').status === 'signed' && s.r('fertig1').papierAm === '2026-12-09' && s.platte()[0].status, 'abgehakt mit Datum');
    ok(s.r('zurueck').status === 'complete' && s.r('zurueck').approval, 'die zurückgegebene Woche bleibt zurückgegeben');
    ok(JSON.stringify(s.log.abgleich) === '["fertig1:signed","fertig2:signed"]', 'beide gehen in den Abgleich', s.log.abgleich);
    ok(s.$('hfPapier').hidden, 'nichts mehr offen: Zettel weg');
    s.log.pdf.length = 0; s.b('bhPapierDrucken()');
    ok(!s.log.pdf.length, 'ohne offene Woche öffnet „Drucken“ nicht das ganze Heft');

    s.r('fertig2').activities = 'Inzwischen ergänzt';
    s.log.toasts.at(-1).knopf.onClick();
    ok(s.r('fertig1').status === 'complete' && !('papierAm' in s.r('fertig1')), 'Rückgängig nimmt Stand und Datum zurück');
    ok(s.r('fertig2').activities === 'Inzwischen ergänzt', 'und lässt neuen Text stehen');
}

gruppe('Ein Häkchen ist keine Freigabe');
{
    const s = await seite({ speicher: { bh_abgabe: 'papier' } });
    s.b(`bhPapierAbhaken(['fertig1'])`);
    const art = (id) => s.b(`bhUnterschriftArt(reports.find(r => r.id === '${id}'))`);
    ok(['fertig1', 'digital', 'ihk', 'zurueck', 'ungueltig', 'fertig2'].map(art).join() === 'papier,digital,ihk,,,', 'Art der Unterschrift', ['fertig1', 'digital', 'ihk', 'zurueck', 'ungueltig', 'fertig2'].map(art));
    const stempel = (id) => s.b(`hfStempel(reports.find(r => r.id === '${id}'))`), hand = (id) => s.b(`hfUnterschriften(reports.find(r => r.id === '${id}'))`);
    ok(/UNTERSCHRIEBEN<small>auf Papier, 09\.12\.2026/.test(stempel('fertig1')), 'Stempel nennt das Papier und das Datum', stempel('fertig1'));
    ok(!hand('fertig1').includes('Herr Muster') && hand('digital').includes('Herr Muster'), 'Name des Ausbilders nur bei echter Freigabe');
    ok(!stempel('ungueltig') && !hand('ungueltig').includes('Herr Muster'), 'ungültige Signatur: weder Stempel noch Name');
    ok(!/Papier/.test(stempel('ihk')), 'IHK-Import bleibt „unterschrieben“ ohne Papier');
    s.b(`duplicateReport('fertig1')`);
    const kopie = s.b('reports').at(-1);
    ok(kopie.status === 'incomplete' && !('papierAm' in kopie), 'Kopie ohne Unterschrift und Datum');
}

gruppe('Mit verbundenem Betrieb zeichnet der Betrieb ab');
for (const [name, extra] of [['bestätigt', { bh_b2b_ok: 'b1' }], ['auf diesem Gerät noch nicht bestätigt', {}]]) {
    const s = await seite({ speicher: Object.assign({ bh_abgabe: 'papier', bh_b2b_status: JSON.stringify({ rolle: 'azubi', betriebId: 'b1' }) }, extra) });
    ok(!s.b('bhPapier()') && s.$('hfPapier').hidden, name + ': Papiermodus zählt nicht');
    ok(s.b(`bhPapierAbhaken(['fertig1'])`) === false && s.r('fertig1').status === 'complete', name + ': abhaken geht nicht');
    s.b(`editReport('fertig1')`);
    ok(s.$('reportStatus').querySelector('[value="signed"]').disabled, name + ': auch nicht über das Statusfeld');
}

gruppe('Bearbeiten nach der Unterschrift');
{
    const s = await seite({ speicher: { bh_abgabe: 'papier' } });
    s.b(`bhPapierAbhaken(['fertig1'])`);
    s.b(`editReport('fertig1')`);
    ok(!s.$('rmPapier').hidden && s.$('reportPapierAm').value === '2026-12-09', 'Datum der Unterschrift steht im Formular');
    s.$('reportPapierAm').value = '2026-12-01';
    await s.b('saveReport({ preventDefault() {} })');
    ok(s.r('fertig1').status === 'signed' && s.r('fertig1').papierAm === '2026-12-01' && !s.log.fragen.length, 'nur das Datum geändert: bleibt unterschrieben, keine Frage', s.log.fragen);

    s.b(`editReport('fertig1')`);
    s.eingabe('reportActivities', 'Ganz anderer Text');
    s.log.antwort = false;
    await s.b('saveReport({ preventDefault() {} })');
    ok(s.log.fragen.length === 1 && s.r('fertig1').status === 'signed' && s.r('fertig1').papierAm === '2026-12-01', 'Text geändert, „bleibt unterschrieben“: Stand bleibt');
    s.b(`editReport('fertig1')`);
    s.eingabe('reportActivities', 'Noch ein anderer Text');
    s.log.antwort = true;
    await s.b('saveReport({ preventDefault() {} })');
    ok(s.r('fertig1').status === 'complete' && !('papierAm' in s.r('fertig1')), 'Text geändert, „neu drucken“: wartet wieder auf Unterschrift');

    s.b(`editReport('ihk')`);
    ok(s.$('rmPapier').hidden && s.$('reportStatus').selectedOptions[0].textContent === 'Unterschrieben', 'IHK-Woche: kein Papierdatum');
    await s.b('saveReport({ preventDefault() {} })');
    ok(s.r('ihk').ihkSigned === true && s.b(`bhUnterschriftArt(reports.find(r => r.id === 'ihk'))`) === 'ihk', 'IHK-Woche bleibt nach dem Speichern eine IHK-Unterschrift');
}

gruppe('Die IHK-Kennzeichnung gilt nur für den Text, den die Kammer gesehen hat');
{
    const quelle = (s, id) => s.b(`BHB2B._intern.berichtZuZeile(reports.find(r => r.id === '${id}'), 'b', 'a')`);
    const IM_BETRIEB = { bh_b2b_status: JSON.stringify({ rolle: 'azubi', betriebId: 'b1' }) };
    for (const [name, speicher] of [['ohne Betrieb', {}], ['mit Betrieb', IM_BETRIEB]]) {
        const s = await seite({ speicher });
        s.b(`editReport('ihk')`);
        s.eingabe('reportActivities', 'Nachträglich geändert');
        s.log.antwort = false;
        const erg = await s.b('saveReport({ preventDefault() {} })');
        ok(erg === false && s.r('ihk').activities !== 'Nachträglich geändert' && s.r('ihk').ihkSigned === true, name + ': „Zurück“ speichert nichts, die Kennzeichnung bleibt am alten Text');
        ok(s.$('reportModal').classList.contains('active') && s.$('reportActivities').value === 'Nachträglich geändert' && s.b('editingId') === 'ihk', name + ': der neue Text steht noch im Formular');
        s.log.antwort = true;
        await s.b('saveReport({ preventDefault() {} })');
        const z = quelle(s, 'ihk');
        ok(s.r('ihk').status === 'complete' && s.r('ihk').ihkSigned !== true && z.status === 'complete', name + ': gespeichert wartet die Woche wieder auf eine Unterschrift', [s.r('ihk'), z.status]);
        ok(s.log.abgleich.at(-1) === 'ihk:complete', name + ': so geht sie auch an den Betrieb', s.log.abgleich);
        ok(s.log.fragen.length === 2 && !/Bleibt unterschrieben/.test(JSON.stringify(s.log.fragen)), name + ': „Bleibt unterschrieben“ steht nicht zur Wahl', s.log.fragen);
    }
    // Auf Papier unterschrieben, danach mit dem Betrieb verbunden: der Ausbilder muss den neuen Text sehen.
    const p = await seite({ wochen: [W('alt', 40, '2026-09-28', '2026-10-02', { status: 'signed', papierAm: '2026-10-07' })], speicher: IM_BETRIEB });
    p.b(`editReport('alt')`);
    p.eingabe('reportActivities', 'Nachträglich geändert');
    await p.b('saveReport({ preventDefault() {} })');
    ok(p.r('alt').status === 'complete' && !/Papier|drucken/i.test(JSON.stringify(p.log.fragen)), 'Papierwoche mit verbundenem Betrieb: liegt wieder beim Ausbilder', [p.r('alt').status, p.log.fragen]);
    // Ein echter Import: Tage samt Samstag, halbe Stunden, eigene Gesamtzahl. Öffnen und speichern ist keine Änderung.
    const tage = { mode: 'daily', dailyActivities: { monday: '• Regale\n• Inventur', tuesday: 'Berufsschule', saturday: 'Notdienst' }, dailyHours: { monday: 7.5, tuesday: 8, wednesday: 0, thursday: 0, friday: 0, saturday: 4 },
        dailySchool: { tuesday: true }, hours: 19.5, status: 'signed', ihkSigned: true, source: 'ihk-import' };
    const t = await seite({ wochen: [W('tage', 41, '2026-10-05', '2026-10-10', tage)], speicher: IM_BETRIEB });
    t.b(`editReport('tage')`); await warten();
    await t.b('saveReport({ preventDefault() {} })');
    ok(!t.log.fragen.length && t.r('tage').ihkSigned === true && quelle(t, 'tage').quelle === 'ihk-import', 'unverändert gespeicherter Import: keine Frage, Kennzeichnung bleibt', t.log.fragen);
}

gruppe('Was sonst noch auf dem Blatt steht');
{
    const tage = (mehr) => Object.assign({ status: 'signed', papierAm: '2026-10-12', mode: 'daily', dailyActivities: { monday: 'Inventur', tuesday: 'Inventur' }, dailyHours: { monday: 8, tuesday: 8, wednesday: 0, thursday: 0, friday: 0 }, dailySchool: { monday: false }, hours: 16 }, mehr);
    const s = await seite({ wochen: [W('t', 41, '2026-10-05', '2026-10-09', tage())], speicher: { bh_abgabe: 'papier' } });
    const aendern = async (tun) => { s.log.fragen.length = 0; s.log.antwort = false; s.b(`editReport('t')`); await warten(); tun(); await s.b('saveReport({ preventDefault() {} })'); return s.log.fragen.length; };
    ok(await aendern(() => {}) === 0, 'nichts geändert: keine Frage', s.log.fragen);
    ok(await aendern(() => { s.eingabe('daily_hours_0', '7'); s.eingabe('daily_hours_1', '9'); }) === 1, 'Stunden zwischen Tagen verschoben: Frage, obwohl die Summe gleich bleibt');
    ok(await aendern(() => { s.$('daily_school_1').checked = true; }) === 1, 'Schultag geändert: Frage');
    ok(await aendern(() => { s.$('reportYear').value = '2'; }) === 1, 'Ausbildungsjahr geändert: Frage');
    ok(await aendern(() => { s.b(`setMode('weekly')`); }) === 1, 'von Tagen auf Wochentext umgestellt: Frage, die Tagesstunden fallen weg');
}

gruppe('Betrieb verbunden, während das Formular offen ist');
{
    const s = await seite({ speicher: { bh_abgabe: 'papier' } });
    s.b(`editReport('fertig1')`);
    s.eingabe('reportStatus', 'signed', 'change');
    s.w.localStorage.setItem('bh_b2b_status', JSON.stringify({ rolle: 'azubi', betriebId: 'b1' }));
    await s.b('saveReport({ preventDefault() {} })');
    ok(s.r('fertig1').status === 'complete' && !s.r('fertig1').papierAm, 'gespeichert als „fertig“, nicht als unterschrieben', s.r('fertig1').status);
}

gruppe('Freigabe, die während der Rückfrage eintrifft');
{
    const s = await seite({ speicher: { bh_abgabe: 'papier' } });
    s.b(`bhPapierAbhaken(['fertig1'])`);
    s.b(`editReport('fertig1')`);
    s.eingabe('reportActivities', 'Geänderter Text');
    s.w.mwlConfirm = async () => { Object.assign(s.r('fertig1'), { approval: frei({ server: true }) }); return true; };
    const erg = await s.b('saveReport({ preventDefault() {} })');
    ok(erg === false && s.r('fertig1').approval && s.r('fertig1').approval.state === 'approved', 'die Freigabe bleibt, gespeichert wird nichts');
    ok(s.$('reportModal').classList.contains('active') && s.$('reportActivities').value === 'Geänderter Text', 'der Text steht noch im Formular');
}

gruppe('Herkunft beim Ausbilder');
{
    const s = await seite({ speicher: { bh_abgabe: 'papier' } });
    const quelle = (id) => s.b(`BHB2B._intern.berichtZuZeile(reports.find(r => r.id === '${id}'), 'b', 'a').quelle`);
    ok(quelle('ihk') === 'ihk-import', 'von der Kammer abgezeichnet: bleibt so', quelle('ihk'));
    s.b(`duplicateReport('ihk')`);
    Object.assign(s.b('reports').at(-1), { id: 'kopie', status: 'signed' });
    ok(quelle('kopie') === 'local', 'eine Kopie davon hat die Kammer nie gesehen', quelle('kopie'));
    s.b(`editReport('ihk')`);
    s.eingabe('reportActivities', 'Nachträglich geändert');
    await s.b('saveReport({ preventDefault() {} })');
    ok(s.r('ihk').status === 'complete', 'geändert und neu gedruckt');
    s.b(`bhPapierAbhaken(['ihk'])`);
    ok(s.r('ihk').status === 'signed' && quelle('ihk') === 'local', 'danach auf Papier unterschrieben: nicht mehr „bei der IHK abgezeichnet“', quelle('ihk'));
}

gruppe('Entwurf wiederherstellen');
{
    const entwurf = (s) => JSON.stringify({ year: '2', week: '40', dateFrom: '2026-09-28', dateTo: '2026-10-02', department: 'IT', activities: 'Drucker eingerichtet und getestet', hours: '40', status: 'signed', papierAm: '2026-10-07', mode: 'weekly', savedAt: new Date('2026-12-09T11:00:00').getTime() });
    let s = await seite({ wochen: [], speicher: { bh_abgabe: 'papier', berichtsheft_draft: entwurf() } });
    s.b('openNewReportModal()'); await warten();
    ok(s.$('reportStatus').value === 'signed' && s.$('reportPapierAm').value === '2026-10-07', 'das eingetragene Datum kommt mit', [s.$('reportStatus').value, s.$('reportPapierAm').value]);
    s = await seite({ wochen: [], speicher: { berichtsheft_draft: entwurf().replace('2026-10-07', '') } });
    s.b('openNewReportModal()'); await warten();
    ok(s.$('reportStatus').value === 'signed' && s.$('reportPapierAm').value === '', 'ein geleertes Datum bleibt leer', s.$('reportPapierAm').value);
    s = await seite({ wochen: [], speicher: { berichtsheft_draft: entwurf(), bh_b2b_status: JSON.stringify({ rolle: 'azubi', betriebId: 'b1' }) } });
    s.b('openNewReportModal()'); await warten();
    ok(s.$('reportActivities').value.length > 10 && s.$('reportStatus').value === 'complete', 'inzwischen mit dem Betrieb verbunden: „fertig“ statt „unterschrieben“', s.$('reportStatus').value);
}

gruppe('Feiertage: Rechnung');
{
    const s = await seite();
    const am = (d, l) => { const f = s.w.mwlFeiertagAm(d, l); return f && f.name + (f.sicher ? '' : '?'); };
    ok(am('2022-11-16', 'SN') === 'Buß- und Bettag' && !am('2022-11-23', 'SN'), 'Bußtag 2022: der 16., nicht der 23.');
    ok(am('2026-11-18', 'SN') === 'Buß- und Bettag' && !am('2026-11-18', 'BY'), 'Bußtag 2026: der 18., nur Sachsen');
    ok(am('2027-03-26', '') === 'Karfreitag' && am('2027-05-17', '') === 'Pfingstmontag', 'bewegliche Feiertage 2027');
    ok(am('2025-08-15', 'BY') === 'Mariä Himmelfahrt?' && am('2025-08-15', 'SL') === 'Mariä Himmelfahrt', 'Mariä Himmelfahrt: Bayern nur teils, Saarland ganz');
    ok(am('2025-10-31', '') === 'Reformationstag?' && !am('2025-10-31', 'BY'), 'ohne Bundesland nur als Vorschlag');
}

gruppe('Feiertage im Formular');
{
    // KW 53/2026 endet mit Neujahr 2027: die Woche liegt in zwei Jahren
    const STUNDEN = { settings: { hours: [0, 8, 8, 8, 8, 6, 0], bundesland: 'BY' }, entries: [] };
    const start = async (mehr) => { const s = await seite(Object.assign({ wochen: [], app: STUNDEN, jetzt: '2026-12-29T12:00:00', speicher: { berichtsheft_mode: 'daily' } }, mehr)); s.b(`currentMode = 'daily'; openNewReportModal()`); return s; };
    let s = await start();
    ok(s.$('daily_4').value === 'Feiertag (Neujahr): keine Tätigkeiten' && !s.$('daily_3').value, 'KW 53/2026: Freitag ist Neujahr, Silvester nicht', [s.$('daily_3').value, s.$('daily_4').value]);
    ok(s.$('daily_feiertag_4').getAttribute('aria-pressed') === 'true' && s.$('daily_hours_4').value === '6', 'Knopf an, Sollstunden des Tages', s.$('daily_hours_4').value);
    ok(s.b('bhFormularHatText()') === false, 'der vorbelegte Feiertag zählt nicht als eigener Text');
    s.klick(s.$('daily_feiertag_4'));
    ok(s.$('daily_4').value === '' && s.$('daily_feiertag_4').getAttribute('aria-pressed') === 'false', 'ein Klick nimmt ihn heraus');
    s.eingabe('daily_4', 'Notdienst im Lager');
    s.klick(s.$('daily_feiertag_4'));
    ok(s.$('daily_4').value === 'Feiertag (Neujahr): keine Tätigkeiten\nNotdienst im Lager', 'wieder antippen lässt eigenen Text stehen', s.$('daily_4').value);
    s.klick(s.$('daily_feiertag_4'));

    s.eingabe('daily_0', 'Regale aufgebaut');
    s.eingabe('reportWeek', '52', 'change');
    ok(s.$('daily_0').value === 'Regale aufgebaut' && s.$('daily_4').value === 'Notdienst im Lager', 'andere KW: geschriebener Text bleibt', [s.$('daily_0').value, s.$('daily_4').value]);
    ok(!!s.$('daily_feiertag_4') && !s.$('daily_feiertag_3') && s.$('reportDateFrom').value === '2026-12-21', 'KW 52: Freitag ist der 1. Weihnachtstag');

    s = await start({ app: Object.assign({}, STUNDEN, { entries: [{ date: '2027-01-01', type: 'holiday', worked: 6 }, { date: '2027-01-01', type: 'work', worked: 4 }] }) });
    ok(s.$('daily_4').value === '', 'am Feiertag gearbeitet: nichts vorbelegt', s.$('daily_4').value);
    s = await start({ app: { settings: { hours: [0, 10, 10, 10, 10, 0, 0], bundesland: 'BY' }, entries: [] } });
    ok(s.$('daily_4').value === '' && !!s.$('daily_feiertag_4'), 'Vier-Tage-Woche: freier Freitag wird nicht zum Feiertag');
    s = await start({ app: { settings: { hours: [0, 8, 8, 8, 8, 8, 0], bundesland: 'BY' }, entries: [] }, jetzt: '2025-08-12T12:00:00' });
    ok(s.$('daily_4').value === '' && s.$('daily_feiertag_4').textContent === 'Mariä Himmelfahrt', 'Mariä Himmelfahrt in Bayern: nur angeboten');
    s = await start({ lang: 'en' });
    ok(/^Public holiday \(.+\): no activities$/.test(s.$('daily_4').value), 'Englisch', s.$('daily_4').value);

    // Bestehende Woche: nichts von selbst
    s = await seite({ wochen: [W('alt', 53, '2026-12-28', '2027-01-01', { mode: 'daily', dailyActivities: { monday: 'Inventur' }, dailyHours: { monday: 8 } })], app: STUNDEN });
    s.b(`editReport('alt')`);
    await warten();
    ok(s.$('daily_4').value === '' && !!s.$('daily_feiertag_4') && s.$('daily_0').value === 'Inventur', 'gespeicherte Woche: Feiertag nur auf Klick');
    s.b('closeReportModal()');

    // Der Feiertag gehört zum Datum: er wandert beim Blättern nicht mit und steht beim Zurückblättern wieder da
    s = await seite({ wochen: [W('alt', 53, '2026-12-28', '2027-01-01', { mode: 'daily', dailyActivities: { monday: 'Inventur', friday: 'Feiertag (Neujahr): keine Tätigkeiten\nNotdienst' }, dailyHours: { monday: 8 } })], app: STUNDEN });
    s.b(`editReport('alt')`); await warten();
    s.eingabe('reportWeek', '52', 'change');
    ok(s.$('daily_4').value === 'Notdienst', 'KW 52: Neujahr wandert nicht auf Weihnachten, eigener Text bleibt', s.$('daily_4').value);
    s.eingabe('reportWeek', '53', 'change');
    ok(s.$('daily_4').value === 'Feiertag (Neujahr): keine Tätigkeiten\nNotdienst' && s.$('daily_0').value === 'Inventur', 'zurück in KW 53: Neujahr steht wieder da', s.$('daily_4').value);

    // Auf /en/ eingetragen, auf der deutschen Seite weiterbearbeitet
    s = await seite({ wochen: [W('alt', 53, '2026-12-28', '2027-01-01', { mode: 'daily', dailyActivities: { friday: "Public holiday (New Year's Day): no activities" }, dailyHours: { monday: 8 } })], app: STUNDEN });
    s.b(`editReport('alt')`); await warten();
    ok(s.$('daily_feiertag_4').getAttribute('aria-pressed') === 'true', 'englischer Eintrag wird auf der deutschen Seite erkannt');
    s.eingabe('reportWeek', '52', 'change');
    ok(s.$('daily_4').value === '', 'und wandert auch nicht auf Weihnachten', s.$('daily_4').value);

    // Wochentext: eine Zeile zum Eintragen
    s = await seite({ wochen: [], app: STUNDEN, jetzt: '2026-12-29T12:00:00' });
    s.b(`currentMode = 'weekly'; openNewReportModal()`);
    const zeile = s.$('rmFeiertage');
    ok(zeile && !zeile.hidden && s.$('reportActivities').value === '', 'Wochentext: Angebot, nichts von selbst');
    zeile.querySelector('button').click();
    ok(s.$('reportActivities').value === 'Freitag, 01.01.: Feiertag (Neujahr): keine Tätigkeiten' && zeile.hidden, 'Klick trägt ihn ein', s.$('reportActivities').value);
}

{
    const app = { settings: { hours: [0, 8, 8, 8, 8, 6, 0], bundesland: 'BY' }, entries: [] };
    let s = await seite({ wochen: [W('alt', 53, '2026-12-28', '2027-01-01', { activities: 'Inventur\nFreitag, 01.01.: Feiertag (Neujahr): keine Tätigkeiten' })], app });
    s.b(`editReport('alt')`); await warten();
    ok(!s.$('rmFeiertage') || s.$('rmFeiertage').hidden, 'Wochentext nennt den Feiertag schon: kein zweites Angebot');
    s = await seite({ wochen: [W('alt', 53, '2026-12-28', '2027-01-01', { activities: "Inventory\nFriday, 01/01: Public holiday (New Year's Day): no activities" })], app });
    s.b(`editReport('alt')`); await warten();
    ok(!s.$('rmFeiertage') || s.$('rmFeiertage').hidden, 'auch nicht bei einem englischen Eintrag');
    s = await seite({ wochen: [], app, jetzt: '2026-12-29T12:00:00', lang: 'en' });
    s.w.mwlEn = (t) => ({ Neujahr: "New Year's Day", Freitag: 'Friday' })[t] || t;
    s.b(`currentMode = 'weekly'; openNewReportModal()`);
    s.$('rmFeiertage').querySelector('button').click();
    ok(s.$('reportActivities').value === "Friday, 01/01: Public holiday (New Year's Day): no activities", 'Englisch ohne deutsche Reste', s.$('reportActivities').value);
}

gruppe('Jede Seite mit dem Urlaubskalender lädt auch die Feiertage');
for (const p of ['index.template.html', 'index.html', 'pages/en/index.html', 'pages/berichtsheft/index.html', 'pages/en/berichtsheft/index.html']) {
    if (!existsSync(new URL('../' + p, import.meta.url))) { console.log('  --    ' + p + ' nicht gebaut'); continue; }
    const h = lies(p), braucht = h.search(/src="[^"]*(vacation-holidays|berichtsheft\/bh-basis)\.js/), da = h.search(/src="[^"]*Assets\/js\/feiertage\.js/);
    ok(braucht > 0 && da > 0 && da < braucht, p, [da, braucht]);
}

console.log(`\n${gut} ok, ${schlecht} fehlgeschlagen`);
process.exit(schlecht ? 1 : 0);
