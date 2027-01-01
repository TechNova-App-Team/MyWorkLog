#!/usr/bin/env node
// ═══ TEST: Angefangener Text im Berichtsheft-Formular ═══
//   node tools/berichtsheft-entwurf.test.mjs
//
// Anlass (01.01.2027, vom Nutzer gemeldet): Bericht von Hand geschrieben, aus Versehen zurueckgewischt oder die Seite
// gewechselt, alles weg. Zusage, die hier gehalten wird: Text, der nicht im Heft steht, geht nur durch „Speichern“
// oder „Verwerfen“ weg, auf keinem anderen Weg.
//
// Echtes Seiten-Markup, echte Skripte samt bh-zurueck.js. Attrappen: Toast, Konfetti, Rueckfrage, Betriebs-Abgleich.
import { readFileSync } from 'node:fs';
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
    'bh-zeiterfassung.js', 'bh-ui-helfer.js', 'bh-tagesmodus.js', 'bh-start.js', 'bh-pdf-modal.js', 'bh-b2b.js', 'bh-zurueck.js'].map(d => lies('Assets/js/berichtsheft/' + d))].join('\n;\n');

const W = (id, week, von, bis, mehr) => Object.assign({ id, year: 1, week, dateFrom: von, dateTo: bis, department: 'IT', activities: 'Drucker eingerichtet und getestet',
    mode: 'weekly', dailyActivities: null, instruction: '', school: '', hours: 40, status: 'complete', updatedAt: '2026-10-05T10:00:00Z' }, mehr);
const TAGE = (mehr) => Object.assign({ monday: '', tuesday: '', wednesday: '', thursday: '', friday: '' }, mehr);
const HEFT = () => [
    W('woche', 40, '2026-09-28', '2026-10-02'),
    W('tage', 41, '2026-10-05', '2026-10-09', { mode: 'daily', dailyActivities: TAGE({ monday: 'Inventur', tuesday: 'Regale' }), dailyHours: { monday: 8, tuesday: 8, wednesday: 8, thursday: 8, friday: 8 }, dailySchool: {} }),
];

async function seite({ wochen = HEFT(), speicher = {}, jetzt = '2026-12-09T12:00:00', lang = 'de' } = {}) {
    const w = new JSDOM(HTML, { runScripts: 'outside-only', url: 'https://myworklog.de/berichtsheft/', pretendToBeVisual: true }).window;
    w.document.documentElement.lang = lang;
    const Echt = w.Date, los = Echt.now();
    // Die Uhr laeuft weiter, sonst haetten alle Entwuerfe dieselbe Zeit.
    const nun = () => new Echt(jetzt).getTime() + Echt.now() - los;
    w.Date = class extends Echt { constructor(...a) { super(...(a.length ? a : [nun()])); } static now() { return nun(); } };
    w.Element.prototype.getClientRects = () => [{}];      // jsdom rechnet kein Layout, bh-zurueck.js fragt danach
    w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
    w.scrollTo = () => {};
    w.BHB2B = { angemeldet: () => false, client: async () => null };
    if (!('berichtsheft_reports' in speicher)) w.localStorage.setItem('berichtsheft_reports', JSON.stringify(wochen));
    for (const k in speicher) w.localStorage.setItem(k, speicher[k]);
    const log = { toasts: [], fragen: [], antwort: true };
    w.__log = log;
    w.mwlConfirm = async (o) => { log.fragen.push(o); return typeof log.antwort === 'function' ? log.antwort(o) : log.antwort; };
    w.mwlAlert = async () => {};
    w.console.error = () => {}; w.console.warn = () => {};
    const kaputt = new Set(), echt = w.Storage.prototype.setItem;
    w.Storage.prototype.setItem = function (k, v) {
        if (kaputt.has(k)) throw new w.DOMException('voll', 'QuotaExceededError');
        return echt.call(this, k, v);
    };
    w.eval(SKRIPTE + `
;showToast = function (text, art, knopf) { __log.toasts.push({ text, art, knopf }); };
launchConfetti = function () {};
window.b2bOnReportSaved = function () {};
var AIStudio = { init() {} };
window.__b = function (c) { return eval(c); };`);
    await new Promise(fertig => w.addEventListener('load', fertig));
    const s = {
        w, log, kaputt, b: w.__b, $: (id) => w.document.getElementById(id),
        r: (id) => w.__b('reports').find(x => x.id === id),
        offen: () => s.$('reportModal').classList.contains('active'),
        entwuerfe: () => JSON.parse(w.localStorage.getItem('berichtsheft_draft') || '[]'),
        klick: (el) => w.__b(el.getAttribute('onclick')),
        eingabe(id, wert, art = 'input') { const el = s.$(id); el.value = wert; el.dispatchEvent(new w.Event(art, { bubbles: true })); },
        // Seite weg und neu: derselbe Speicher, sonst nichts
        async neu() {
            w.dispatchEvent(new w.Event('pagehide'));
            const alt = {};
            for (let i = 0; i < w.localStorage.length; i++) alt[w.localStorage.key(i)] = w.localStorage.getItem(w.localStorage.key(i));
            return seite({ speicher: alt, jetzt: new Echt(nun()).toISOString(), lang });
        },
        speichern: () => w.__b('saveReport({ preventDefault() {} })'),
        buehne: () => s.$('hfNow').textContent,
    };
    return s;
}
const warten = (ms = 60) => new Promise(r => setTimeout(r, ms));
const bis = async (wahr) => { for (let i = 0; i < 150 && !wahr(); i++) await warten(20); };

// ── Jeder Weg hinaus, aus jedem Formular ──
const WEGE = {
    'Zurückwischen': async (s) => { await bis(() => s.w.history.state && s.w.history.state.bhEbene); s.w.history.back(); await bis(() => !s.offen() || s.log.toasts.length); return s; },
    'Escape': async (s) => { s.w.document.dispatchEvent(new s.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return s; },
    'das X': async (s) => { s.klick(s.w.document.querySelector('#reportModal .modal-close')); return s; },
    'Abbrechen': async (s) => { s.klick(s.w.document.querySelector('#reportModal .rm-abbrechen')); return s; },
    'Klick daneben': async (s) => { s.$('reportModal').dispatchEvent(new s.w.MouseEvent('click', { bubbles: true })); return s; },
    'Seite gewechselt': (s) => s.neu(),
};
const FORMULARE = {
    'neue Woche, Tage': { auf: `currentMode = 'daily'; openNewReportModal()`, feld: 'daily_2' },
    'neue Woche, Wochentext': { auf: `currentMode = 'weekly'; openNewReportModal()`, feld: 'reportActivities' },
    'neue Woche, nur Berufsschule': { auf: `currentMode = 'weekly'; openNewReportModal()`, feld: 'reportSchool' },
    'gespeicherte Woche, Tage': { auf: `editReport('tage')`, feld: 'daily_2', id: 'tage' },
    'gespeicherte Woche, Wochentext': { auf: `editReport('woche')`, feld: 'reportActivities', id: 'woche' },
};
gruppe('Kein Weg aus dem Formular kostet Text');
await Promise.all(Object.entries(FORMULARE).flatMap(([form, f]) => Object.entries(WEGE).map(async ([weg, gehen]) => {
    let s = await seite();
    s.b(f.auf);
    await warten();
    s.eingabe(f.feld, 'Kurz');      // auch wenige Zeichen zaehlen
    const vorher = s.w.localStorage.getItem('berichtsheft_reports');
    s = await gehen(s);
    const zu = !s.offen(), heft = s.w.localStorage.getItem('berichtsheft_reports') === vorher;
    s.b(f.auf.replace(/currentMode = '\w+'; /, ''));
    await warten();
    ok(zu && heft && s.$(f.feld) && s.$(f.feld).value === 'Kurz' && s.b('editingId') === (f.id || null), `${weg} (${form})`, { zu, heft, da: s.$(f.feld) && s.$(f.feld).value });
})));

gruppe('Weg ist er nur durch Speichern oder Verwerfen');
{
    const s = await seite();
    s.b(`currentMode = 'daily'; openNewReportModal()`);
    s.eingabe('daily_0', 'Server aufgesetzt'); s.eingabe('reportDepartment', 'Technik'); s.$('daily_school_3').checked = true;
    s.b('closeReportModal()');
    ok(/Entwurf/.test(s.log.toasts.at(-1).text) && s.log.toasts.at(-1).knopf.label === 'Weiterschreiben', 'die Meldung sagt, dass der Text noch da ist, und führt zurück', s.log.toasts.at(-1));
    ok(/KW 50 ist noch nicht gespeichert/.test(s.buehne().replace(/\u00a0/g, ' ')), 'die Bühne zeigt die angefangene Woche', s.buehne());
    ok(/Server aufgesetzt/.test(s.$('hfStapel').textContent), 'der Text liegt auf dem Blatt');
    s.log.toasts.at(-1).knopf.onClick();
    ok(s.offen() && s.$('daily_0').value === 'Server aufgesetzt' && s.$('reportDepartment').value === 'Technik' && s.$('daily_school_3').checked, '„Weiterschreiben“: Text, Abteilung und Schultag sind da');
    ok(/Noch nicht gespeichert, Stand heute, \d\d:\d\d/.test(s.$('rmEntwurf').textContent), 'im Formular steht, dass er noch nicht gespeichert ist', s.$('rmEntwurf').textContent);
    ok(!s.log.fragen.length, 'ohne Rückfrage, die man wegwischen könnte');
    ok(await s.speichern() === true && s.b('reports').length === 3 && !s.entwuerfe().length, 'gespeichert: eine Woche mehr, kein Entwurf');
    await warten(1700);
    ok(!s.entwuerfe().length && !/noch nicht gespeichert/.test(s.buehne()), 'und er kommt auch nach dem Autospeicher nicht zurück');
    s.b('openNewReportModal()');
    ok(!s.$('rmEntwurf') && s.$('daily_0').value === '', 'das nächste Formular ist leer');
}
{
    const s = await seite();
    s.b(`currentMode = 'daily'; openNewReportModal()`);
    s.eingabe('daily_0', 'Server aufgesetzt');
    s.klick(s.w.document.querySelector('#reportModal .rm-abbrechen'));
    ok(s.log.toasts.at(-1).knopf.label === 'Verwerfen', '„Abbrechen“ bietet das Verwerfen gleich an');
    s.log.toasts.at(-1).knopf.onClick();
    ok(!s.entwuerfe().length && !/noch nicht gespeichert/.test(s.buehne()), 'verworfen: Entwurf und Karte weg');
    s.log.toasts.at(-1).knopf.onClick();
    ok(s.entwuerfe().length === 1 && /Server aufgesetzt/.test(s.$('hfStapel').textContent), '„Rückgängig“ holt ihn wieder');
    s.b('openNewReportModal()');
    s.eingabe('daily_1', 'Noch ein Satz');
    s.$('rmEntwurf').querySelector('button').click();
    ok(s.offen() && s.$('daily_0').value === '' && !s.$('rmEntwurf') && !s.entwuerfe().length, 'im Formular verworfen: leeres Formular');
    s.log.toasts.at(-1).knopf.onClick();
    ok(s.$('daily_0').value === 'Server aufgesetzt' && s.$('daily_1').value === 'Noch ein Satz', 'auch dort geht Rückgängig, samt dem letzten Satz');
}

gruppe('Kein Entwurf, wo nichts verloren geht');
{
    const NEUJAHR = { jetzt: '2026-12-29T12:00:00' };
    let s = await seite(NEUJAHR);
    s.b(`currentMode = 'daily'; openNewReportModal()`);
    ok(/Neujahr/.test(s.$('daily_4').value), 'Gegenprobe: Neujahr steht im Formular');
    s.b('closeReportModal()');
    ok(!s.entwuerfe().length && !s.log.toasts.length, 'nur der vorbelegte Feiertag');
    for (const id of ['woche', 'tage']) {
        s.b(`editReport('${id}')`); await warten(); s.b('closeReportModal()');
        ok(!s.entwuerfe().length && !s.log.toasts.length, 'gespeicherte Woche nur angesehen: ' + id);
    }
    s.b(`editReport('woche')`);
    s.eingabe('reportActivities', 'Anders'); s.b('saveDraft()');
    ok(s.entwuerfe().length === 1, 'Gegenprobe: geändert gibt einen Entwurf');
    s.eingabe('reportActivities', 'Drucker eingerichtet und getestet'); s.b('closeReportModal()');
    ok(!s.entwuerfe().length, 'Änderung selbst zurückgenommen: Entwurf weg');
    // Der Assistent hat seinen Text selbst noch. Ein Entwurf lohnt erst, wenn der Azubi daran schreibt.
    s.b(`currentMode = 'daily'; openNewReportModal({ vorlage: true })`); s.eingabe('daily_0', 'Vom Assistenten'); s.b('closeReportModal()');
    ok(!s.entwuerfe().length, 'vom Assistenten gefüllt, nichts geändert');
    s.b('openNewReportModal({ vorlage: true })'); s.eingabe('daily_0', 'Von mir verbessert');
    s.b('bhEntwurfSpaeter({ isTrusted: true }); closeReportModal()');
    ok(s.entwuerfe().length === 1, 'vom Assistenten gefüllt und selbst geändert: bleibt');
}

gruppe('Mehrere Wochen, auch aus dem Vorjahr');
{
    const s = await seite({ jetzt: '2027-01-02T12:00:00' });
    const schreib = (kw, jahr, text) => { s.b(`currentMode = 'weekly'; neueWoche(${kw}, ${jahr})`); s.eingabe('reportActivities', text); s.b('closeReportModal()'); };
    schreib(50, 2025, 'Dezember 2025'); schreib(50, 2026, 'Dezember 2026'); schreib(53, 2026, 'Jahreswechsel');
    const lesen = (kw, jahr) => { s.b(`neueWoche(${kw}, ${jahr})`); const t = [s.$('reportActivities').value, s.$('reportDateFrom').value, s.$('reportWeek').value]; s.b('closeReportModal()'); return t.join(); };
    ok(lesen(50, 2025) === 'Dezember 2025,2025-12-08,50', 'KW 50/2025', lesen(50, 2025));
    ok(lesen(50, 2026) === 'Dezember 2026,2026-12-07,50', 'KW 50/2026 ist eine andere Woche', lesen(50, 2026));
    ok(lesen(53, 2026) === 'Jahreswechsel,2026-12-28,53', 'KW 53 über den Jahreswechsel', lesen(53, 2026));
    ok(lesen(49, 2026) === ',2026-11-30,49', 'eine unberührte Woche bleibt leer', lesen(49, 2026));
    ok(s.entwuerfe().length === 3, 'alle drei liegen nebeneinander');
    s.b('openNewReportModal()');
    ok(s.$('reportActivities').value === 'Jahreswechsel', '„Neuer Bericht“ holt den jüngsten');
    s.b('closeReportModal()');
    s.b(`neueWoche(50, 2025)`); await s.speichern();
    ok(s.b('reports').some(r => r.dateFrom === '2025-12-08') && s.entwuerfe().map(e => e.w.activities).sort().join() === 'Dezember 2026,Jahreswechsel', 'eine gespeichert, die anderen bleiben', s.entwuerfe().map(e => e.w.activities));
}

gruppe('Gespeicherte Woche weiterbearbeiten');
{
    const s = await seite();
    s.b(`editReport('tage')`); s.eingabe('daily_1', ''); s.eingabe('daily_2', 'Neu dazu'); s.b('closeReportModal()');
    ok(s.r('tage').dailyActivities.tuesday === 'Regale', 'im Heft steht weiter die alte Fassung');
    ok(/Deine Änderungen sind noch da/.test(s.buehne()), 'die Bühne sagt, dass es eine Änderung ist');
    s.b('openNewReportModal()');
    ok(s.$('daily_2').value === '', 'sie taucht nicht in einer neuen Woche auf');
    s.b(`closeReportModal(); editReport('tage')`);
    ok(s.$('daily_0').value === 'Inventur' && s.$('daily_1').value === '' && s.$('daily_2').value === 'Neu dazu', 'auch der geleerte Dienstag bleibt leer', s.$('daily_1').value);
    ok(!/danach noch geändert/.test(s.$('rmEntwurf').textContent), 'unverändert im Heft: kein Hinweis');
    s.b('closeReportModal()');
    s.r('tage').updatedAt = '2026-12-09T13:00:00Z';
    s.b(`editReport('tage')`);
    ok(s.$('daily_2').value === 'Neu dazu' && /danach noch geändert/.test(s.$('rmEntwurf').textContent), 'inzwischen woanders geändert: der Hinweis sagt es');
    s.$('rmEntwurf').querySelector('button').click();
    ok(s.$('daily_1').value === 'Regale' && s.$('daily_2').value === '' && s.b('editingId') === 'tage', '„Änderungen verwerfen“ zeigt die Fassung im Heft');
    s.b('closeReportModal()');

    s.b(`editReport('woche')`); s.eingabe('reportActivities', 'Später ergänzt'); s.b('closeReportModal()');
    s.b(`reports = reports.filter(r => r.id !== 'woche')`);
    s.b(`bhEntwurfOeffnen(bhEntwurfOffen().sid)`);
    ok(s.offen() && s.$('reportActivities').value === 'Später ergänzt' && s.b('editingId') === null, 'Woche inzwischen gelöscht: der Text wird eine neue');
    await s.speichern();
    ok(s.b('reports').some(r => r.activities === 'Später ergänzt') && !s.entwuerfe().length, 'und lässt sich speichern');

    const f = await seite();
    f.b(`editReport('woche')`); f.eingabe('reportActivities', 'Zu spät'); f.b('closeReportModal()');
    Object.assign(f.r('woche'), { status: 'signed', approval: { state: 'approved', server: true, by: 'Herr Muster' } });
    f.b('renderNow()');
    ok(!/Herr Muster|noch nicht gespeichert/.test(f.buehne()) && f.entwuerfe().length === 1, 'inzwischen abgezeichnet: keine Karte, die ins Leere führt');
}

gruppe('Umschalten zwischen Tagen und Wochentext');
{
    const s = await seite({ jetzt: '2026-12-29T12:00:00' });
    const um = (id) => s.klick(s.$(id));
    s.b(`currentMode = 'daily'; openNewReportModal()`);
    s.eingabe('daily_0', 'Montagstext'); s.eingabe('daily_hours_0', '6'); s.$('daily_school_1').checked = true;
    um('btnDailyModal');
    ok(s.$('daily_0').value === 'Montagstext', 'Tipp auf das schon gewählte „Täglich“ leert nichts');
    um('btnWeeklyModal'); um('btnDailyModal');
    ok(s.$('daily_0').value === 'Montagstext' && s.$('daily_hours_0').value === '6' && s.$('daily_school_1').checked && /Neujahr/.test(s.$('daily_4').value), 'hin und zurück: Text, Stunden, Schultag und Feiertag bleiben');
    um('btnWeeklyModal'); s.b('closeReportModal(); openNewReportModal()');
    ok(s.b('currentMode') === 'weekly', 'im Wochentext geschlossen');
    um('btnDailyModal');
    ok(s.$('daily_0').value === 'Montagstext', 'die Tage dahinter sind auch danach noch da');
    s.b('closeReportModal()');
    s.b(`currentMode = 'weekly'; neueWoche(49, 2026)`); um('btnDailyModal');
    ok(s.$('daily_0').value === '', 'in eine andere Woche wandern sie nicht');
}

gruppe('Sonderfälle');
{
    // Speicher voll: nicht still verlieren. Zurueckwischen versucht Escape UND den Schliessen-Knopf.
    const s = await seite();
    s.b(`currentMode = 'weekly'; openNewReportModal()`); s.eingabe('reportActivities', 'Passt nicht mehr rein');
    s.kaputt.add('berichtsheft_draft');
    await WEGE['Zurückwischen'](s);
    ok(s.offen() && s.$('reportActivities').value === 'Passt nicht mehr rein' && s.log.toasts.at(-1).art === 'error', 'Speicher voll: das Formular bleibt offen und sagt warum', s.log.toasts);
    await warten(1000);
    s.b('closeReportModal()');
    ok(!s.offen(), 'beim zweiten Mal geht es zu');
}
{
    // Waehrend der Frage „KW gibt es schon“ schliesst Escape das Formular dahinter
    const s = await seite();
    s.b(`currentMode = 'weekly'; neueWoche(40, 2026)`); s.eingabe('reportActivities', 'Zweite Fassung');
    s.log.antwort = () => { s.b('closeReportModal()'); return true; };
    ok(await s.speichern() === true && s.b('reports').length === 3 && !s.entwuerfe().length, 'gespeichert, obwohl das Formular schon zu war: kein Entwurf bleibt', s.entwuerfe());
    s.log.antwort = () => { s.b('closeReportModal()'); return false; };
    s.b(`neueWoche(40, 2026)`); s.eingabe('reportActivities', 'Dritte Fassung');
    ok(await s.speichern() === false && s.entwuerfe().length === 1, 'nicht gespeichert: der Entwurf bleibt');
}
{
    // Die Woche kommt vom Assistenten ins Heft, von Hand liegt dort noch etwas
    const s = await seite();
    s.b(`currentMode = 'weekly'; openNewReportModal()`); s.eingabe('reportActivities', 'Von Hand'); s.b('closeReportModal()');
    s.b('openNewReportModal({ vorlage: true })');
    ok(s.$('reportActivities').value === '', 'der Assistent bekommt ein leeres Formular');
    s.eingabe('reportActivities', 'Vom Assistenten'); await s.speichern();
    ok(s.entwuerfe().length === 1 && s.entwuerfe()[0].w.activities === 'Von Hand', 'der eigene Text bleibt daneben liegen');
}
{
    const alt = (stunden) => JSON.stringify({ year: '1', week: '50', dateFrom: '2026-12-07', dateTo: '2026-12-11', activities: 'Aus der alten Fassung', mode: 'weekly', savedAt: new Date('2026-12-09T12:00:00').getTime() - stunden * 3600000 });
    let s = await seite({ speicher: { berichtsheft_draft: alt(2) } });
    s.b('openNewReportModal()');
    ok(s.$('reportActivities').value === 'Aus der alten Fassung', 'Entwurf von vor dem Update kommt mit');
    await s.speichern();
    ok(s.w.localStorage.getItem('berichtsheft_draft') === null, 'und ist nach dem Speichern weg');
    s = await seite({ speicher: { berichtsheft_draft: alt(900) } });
    ok(!/noch nicht gespeichert/.test(s.buehne()), 'ein vergessener von früher taucht nicht plötzlich auf');
    s = await seite({ speicher: { berichtsheft_draft: '{kaputt' } });
    s.b('openNewReportModal()');
    ok(s.offen(), 'unlesbarer Speicher: das Formular geht trotzdem auf');
}
{
    // Text im Fenster markiert, Maus daneben losgelassen
    const s = await seite();
    s.b('openNewReportModal()');
    s.$('reportWeek').dispatchEvent(new s.w.Event('pointerdown', { bubbles: true }));
    s.$('reportModal').dispatchEvent(new s.w.MouseEvent('click', { bubbles: true }));
    ok(s.offen(), 'drinnen gedrückt, daneben losgelassen: bleibt offen');
}
{
    const s = await seite({ lang: 'en' });
    s.b(`currentMode = 'weekly'; openNewReportModal()`); s.eingabe('reportActivities', 'Set up printers'); s.b('closeReportModal()');
    const t = [s.log.toasts.at(-1).text, s.log.toasts.at(-1).knopf.label, s.$('hfNow').querySelector('.hf-now-titel').textContent, s.$('hfNow').querySelector('.hf-now-text').textContent];
    s.b('openNewReportModal()');
    t.push(s.$('rmEntwurf').textContent, s.$('charCount').textContent);
    ok(t.every(x => x && !/[äöüß]|Entwurf|Woche|Verwerfen|Zeichen/.test(x)), 'Englisch ohne deutsche Reste', t);
}

console.log(`\n${gut} ok, ${schlecht} fehlgeschlagen`);
process.exit(schlecht ? 1 : 0);
