// Gesetzliche Feiertage stehen von selbst da (feiertageAbgleichen in vacation-holidays.js).
//   node tools/feiertage-automatisch.test.mjs
// Echtes Formular, echter Bearbeiten-Dialog, echtes save() und die echten Wege Papierkorb, Import,
// KI-Assistent, P2P, Backup und Job in EINEM eval. Der Massstab ist ueberall derselbe: Nach jedem
// Weg muss der Tag so aussehen, als haette es den automatischen Eintrag nie gegeben.
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { c ? (pass++, console.log('  ok    ' + n)) : (fail++, console.log('  FEHLT ' + n + (d !== '' ? '  → ' + d : ''))); };
const gleich = (n, ist, soll) => ok(n + '  (' + JSON.stringify(ist) + ')', JSON.stringify(ist) === JSON.stringify(soll), 'erwartet ' + JSON.stringify(soll));
const lies = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
const funktion = (src, kopf, ende = '\n    }\n') => { const a = src.indexOf(kopf); if (a < 0) throw new Error('nicht gefunden: ' + kopf); return src.slice(a, src.indexOf(ende, a) + ende.length); };

const html = lies('components/dashboard/dashboard.html'), modals = lies('components/modals/modals.html');
const ea = modals.indexOf('<div class="modal ed" id="editEntryModal"');
const dialog = modals.slice(ea, modals.indexOf('<!-- WEATHER EXPERIENCE', ea));
const dom = new JSDOM('<!doctype html><html lang="de"><body><div id="view-history"></div>' + html + dialog + '</body></html>',
    { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://myworklog.de/' });
const w = dom.window;
w.console.log = () => {};
Object.defineProperty(w, 'crypto', { value: globalThis.crypto });

// Verstellbare Uhr. Ortszeit, also unabhaengig davon, in welcher Zeitzone der Test laeuft.
const Echt = w.Date;
let jetzt = 0;
w.Date = class extends Echt { constructor(...a) { super(...(a.length ? a : [jetzt])); } static now() { return (jetzt += 10); } };
const uhr = (tag, zeit = '12:00') => { jetzt = new Echt(tag + 'T' + zeit + ':00').getTime(); };

const utils = lies('components/core/utils.js'), trash = lies('components/core/trash.js'), jobs = lies('components/jobs/jobs.js');
const dn = lies('components/dashboard/dashboard-neu.js'), extras = lies('components/core/dashboard-extras.js');
const dnTeil = kopf => funktion(dn, kopf, '\n}\n');
w.eval(`
    var fragen = [], meldungen = [], geladen = 0, editId = null;
    var timer = { id: null, start: 0, paused: 0, running: false, log: [], breakTime: 0 };
    var data = { entries: [], trash: [], customEntryTypes: [], settings: {} };
    function updateUI() { geladen++; } function checkAlertsThresholds() {}
    function renderLists() {} function renderGoalsView() {} function renderHistoryView() {} function renderAll() {} function renderBackupsList() {}
    function renderTrashModal() {} function saveTimerState() {} function resetTimerUI() {} function renderJobManager() {} function populateJobSelect() {} function collectJobManager() {}
    function showCustomMessage(t, m, a) { meldungen.push([t, m, a]); } function showSuccessToast() {}
    function showCustomConfirm(t, m, ja, nein, o) { fragen.push({ t, m, ja, nein, o }); }
    function openMoodSelector() {} function mwlLocale() { return 'de-DE'; } function esc(s) { return String(s); } function getWeek() { return 1; }
    function getAllEntryTypes() { return [{ id: 'work' }, { id: 'school' }, { id: 'vacation' }, { id: 'sick' }, { id: 'holiday' }]; }
    function getEntryTypeInfo() { return null; } function getTypeIconHTML() { return ''; } function getTypeRgb() { return '1,2,3'; }
    var formJob = 'primary'; function getFormJobId() { return formJob; }
    function p2pEintragSauber() { return true; }
    function L(de) { return de; }
    var PRIMARY_JOB_ID = 'primary'; function migrateJobs() {}
` + ['getJobs', 'getPrimaryJob', 'getJobById', 'getEntryJobId', 'getJobHours', 'getJobBreak', 'removeJob', 'recomputeEntryForJob'].map(n => funktion(jobs, '    function ' + n + '(')).join('\n') + '\n'
  + [lies('Assets/js/feiertage.js'), funktion(lies('components/core/mini-calendar-week.js'), '    function toLocalISODate('),
      lies('components/core/storage-save.js'), lies('components/core/vacation-holidays.js'), extras,
      lies('components/dashboard/dashboard.js'), lies('components/core/school-rules.js'), lies('components/core/entry-edit.js'),
      funktion(utils, '    function undoDelete()'), funktion(trash, '    function restoreSingleTrash('),
      funktion(lies('components/core/p2p-sync.js'), '    function p2pSmartMerge('), funktion(lies('components/core/settings-panel.js'), '    function mergeBackup('),
      lies('components/import/import.js'), lies('Assets/js/ki-krypto.js'), lies('Assets/js/ki-app-briefkasten.js'), lies('components/core/ki-assistent.js')].join('\n;\n')
  + '\n;window.__a = c => eval(c);');
const js = w.__a, $ = id => w.document.getElementById(id);
const D = () => js('data');

// ── Werkzeug ──
const WEIHNACHT = '2026-12-25', NEUJAHR = '2027-01-01';   // beides Freitag
const typen = $('inpType');
['work', 'school', 'vacation', 'sick', 'holiday'].forEach(t => { if (![...typen.options].some(o => o.value === t)) { const o = w.document.createElement('option'); o.value = t; typen.appendChild(o); } });
let nr = 0;
const eintrag = (date, type = 'work', worked = 8, expected = 8, x = {}) => Object.assign({ id: 1700000000000 + ++nr, date, type, worked, expected, diff: type === 'work' ? worked - expected : 0, info: '', jobId: 'primary', timestamp: 1700000000000 + nr }, x);
function neu({ heute = '2026-12-30', land = '', erster = '2026-12-01', settings = {}, jobs: j } = {}) {
    uhr(heute); w.localStorage.clear();
    js('fragen').length = 0; js('meldungen').length = 0;
    w.__neu = { entries: erster ? [eintrag(erster)] : [], trash: [], customEntryTypes: [],
        settings: Object.assign({ hours: [0, 8, 8, 8, 8, 8, 0], break: { min: [0, 0, 0, 0, 0, 0, 0], thresh: 6 }, vacation: { mode: 'days', usedManual: 0 }, projects: [], bundesland: land,
            jobs: [{ id: 'primary', name: 'Haupt', primary: true }].concat(j || []) }, settings) };
    js('data = window.__neu'); js('timer = { id: null, start: 0, paused: 0, running: false, log: [], breakTime: 0 }');
}
const lauf = () => js('feiertageAbgleichen()'), save = () => js('save()');
const auto = d => D().entries.filter(e => js('istAutoFeiertag')(e) && (!d || e.date === d));
const tag = d => D().entries.filter(e => e.date === d);
const zahl = d => [tag(d).reduce((s, e) => s + e.worked, 0), tag(d).reduce((s, e) => s + e.expected, 0), tag(d).reduce((s, e) => s + e.diff, 0)];
function eintragen(type, date, zeit = ['', ''], stunden = '') {
    $('inpDate').value = date; typen.value = type;
    w.document.querySelector('input[name="schoolDayMode"][value="ganz"]').checked = true;
    js('toggleTimeInputs()');
    $('inpStart').value = zeit[0]; $('inpEnd').value = zeit[1]; $('inpHours').value = stunden; $('inpBreak').value = ''; $('inpNotes').value = ''; $('inpProject').value = '';
    js('handleEntry()');
}
const loeschen = e => { const i = D().entries.findIndex(x => x.id === e.id), [r] = D().entries.splice(i, 1); D().trash.push({ entry: r, originalIndex: i, deletedAt: 1 }); js('schultagNachziehen')(r); save(); };
const daten = () => auto().map(e => e.date).sort();

console.log('\n0. Das echte save() ruft den Abgleich, und zwar vor dem Schreiben');
{
    const q = lies('components/core/storage-save.js'), a = q.indexOf('function save()');
    const ruf = q.indexOf('feiertageAbgleichen()', a), schreibt = q.indexOf("localStorage.setItem('tg_pro_data', JSON.stringify(data))", a), kopie = q.indexOf('const snapshot', a);
    ok('Reihenfolge stimmt', a > 0 && ruf > a && ruf < kopie && ruf < schreibt, [a, ruf, kopie, schreibt].join());
    ok('beim Start ebenfalls', /dedupeDayExpected\(\), frei = feiertageAbgleichen\(\)/.test(lies('components/core/init-app.js')));
}

console.log('\n1. Eintragen');
neu(); ok('meldet eine Aenderung', lauf() === true);
gleich('nur der 25.12., der 26. ist ein Samstag ohne Soll', daten(), [WEIHNACHT]);
const e1 = auto()[0];
gleich('zaehlt das Tagessoll, Saldo 0', zahl(WEIHNACHT), [8, 8, 0]);
ok('traegt den Namen', e1.info === 'Feiertag | 1. Weihnachtstag', e1.info);
ok('id ist eine ganze Zahl und liegt vor dem Tag', Number.isInteger(e1.id) && e1.id < new Echt(WEIHNACHT + 'T00:00:00').getTime(), e1.id);
ok('Zeitstempel 0: jede echte Bearbeitung ist neuer', e1.timestamp === 0);
ok('zweiter Lauf aendert nichts', lauf() === false && auto().length === 1);
neu({ heute: '2026-12-24' }); lauf(); gleich('am Tag davor noch nichts', daten(), []);
uhr(WEIHNACHT, '00:05'); lauf(); gleich('am Feiertag selbst ab Mitternacht', daten(), [WEIHNACHT]);
neu({ heute: '2027-01-05' }); lauf(); gleich('ueber den Jahreswechsel', daten(), [WEIHNACHT, NEUJAHR]);
neu({ heute: '2026-12-30', settings: { hours: [0, 7.5, 7.5, 7.5, 7.5, 5, 0] } }); lauf(); gleich('Soll kommt aus den Einstellungen', zahl(WEIHNACHT), [5, 5, 0]);
neu({ heute: '2026-12-30', settings: { hours: [0, 8, 8, 8, 8, 0, 0] } }); lauf(); gleich('ohne Soll am Freitag kein Eintrag', daten(), []);
neu({ heute: '2026-12-31', settings: { hours: [0, 0, 8, 8, 8, 8, 8] } }); lauf(); gleich('mit Soll am Samstag auch der 26.', daten(), [WEIHNACHT, '2026-12-26']);

console.log('\n2. Ab wann');
neu({ erster: null }); ok('ohne eigenen Eintrag passiert nichts', lauf() === false && !D().entries.length && !('feiertage' in D().settings));
neu({ erster: '2026-12-28' }); lauf(); gleich('nichts vor dem ersten eigenen Eintrag', daten(), []);
neu({ erster: null }); D().entries.push(eintrag('2026-12-01', 'korrektur', 0, 0, { diff: 5 })); lauf(); gleich('eine Saldo-Korrektur ist kein Anfang', daten(), []);
neu({ heute: '2027-03-01', erster: '2026-01-01' }); lauf(); gleich('beim ersten Mal hoechstens vier Wochen zurueck', daten(), []);
neu({ heute: '2026-12-20', erster: '2026-01-05' }); lauf(); save(); uhr('2027-03-01'); lauf();
gleich('danach lueckenlos seit dem letzten Lauf', daten(), [WEIHNACHT, NEUJAHR]);

console.log('\n3. Welche Feiertage');
neu({ heute: '2027-01-08', land: 'BY' }); lauf(); gleich('Bayern: auch Heilige Drei Könige', daten(), [WEIHNACHT, NEUJAHR, '2027-01-06']);
neu({ heute: '2027-01-08', land: '' }); lauf(); gleich('ohne Bundesland nur die bundesweiten', daten(), [WEIHNACHT, NEUJAHR]);
D().settings.bundesland = 'BW'; save(); gleich('Bundesland nachgetragen → kommt dazu', daten(), [WEIHNACHT, NEUJAHR, '2027-01-06']);
D().settings.bundesland = 'NW'; save(); gleich('Bundesland gewechselt → geht wieder', daten(), [WEIHNACHT, NEUJAHR]);
D().settings.bundesland = 'ST'; save(); gleich('… und kommt beim Zurueckwechseln wieder', daten(), [WEIHNACHT, NEUJAHR, '2027-01-06']);
neu({ heute: '2027-05-31', land: 'SN', erster: '2027-05-03' }); lauf();
ok('Fronleichnam gilt in Sachsen nur teilweise: nicht eingetragen', js('mwlFeiertage')(2027, 'SN').some(f => f.date === '2027-05-27' && f.teils) && !daten().includes('2027-05-27'), daten().join());
neu({ heute: '2027-05-31', land: 'NW', erster: '2027-05-03' }); lauf(); ok('Gegenprobe: in NRW schon', daten().includes('2027-05-27'), daten().join());

console.log('\n4. Arbeit am Feiertag zaehlt gleich, egal was zuerst da war');
neu(); D().settings.feiertage = { aus: true }; eintragen('work', WEIHNACHT, ['08:00', '14:00']); const massstab = zahl(WEIHNACHT);
gleich('Massstab ohne Automatik: 6 h gegen 8 h', massstab, [6, 8, -2]);
neu(); lauf(); ok('Feiertag steht schon da', auto(WEIHNACHT).length === 1); js('fragen').length = 0; eintragen('work', WEIHNACHT, ['08:00', '14:00']);
gleich('Feiertag zuerst', zahl(WEIHNACHT), massstab); ok('er ist gewichen', !auto().length && tag(WEIHNACHT).length === 1);
ok('keine Meldung „Zusatzzeit“', !js('meldungen').some(m => /Zusatz/.test(m[0])), JSON.stringify(js('meldungen')));
lauf(); gleich('Arbeit zuerst', zahl(WEIHNACHT), massstab);
loeschen(tag(WEIHNACHT)[0]); gleich('Arbeit geloescht → Feiertag ist wieder da', [daten(), zahl(WEIHNACHT)], [[WEIHNACHT], [8, 8, 0]]);
js('undoDelete()'); gleich('Loeschen rueckgaengig → Arbeit zaehlt, Feiertag weg', [daten(), zahl(WEIHNACHT)], [[], massstab]);
neu(); lauf(); for (const [t, soll] of [['sick', [8, 8, 0]], ['vacation', [8, 8, 0]], ['school', [8, 8, 0]], ['holiday', [8, 8, 0]]]) {
    eintragen(t, WEIHNACHT); gleich(t + ' ersetzt den Feiertag', [auto().length, tag(WEIHNACHT).length, zahl(WEIHNACHT)], [0, 1, soll]);
    loeschen(tag(WEIHNACHT)[0]); ok('… und geloescht kommt er zurueck', auto(WEIHNACHT).length === 1);
}
D().entries.push(eintrag(WEIHNACHT, 'korrektur', 0, 0, { diff: 3 })); save(); ok('eine Saldo-Korrektur verdraengt ihn nicht', auto(WEIHNACHT).length === 1);

console.log('\n5. Rueckfrage „als Plus“');
neu(); lauf(); eintragen('work', WEIHNACHT, ['08:00', '14:00']);
const f5 = js('fragen');
ok('fragt genau einmal', f5.length === 1 && /Feiertag/.test(f5[0].t), JSON.stringify(f5.map(f => f.t)));
ok('nennt Namen und Zahlen', /1\. Weihnachtstag/.test(f5[0].m) && /6\xa0h/.test(f5[0].m) && /8\xa0h/.test(f5[0].m), f5[0].m);
f5[0].nein(); gleich('„Normaler Tag“ laesst alles', zahl(WEIHNACHT), [6, 8, -2]);
f5[0].ja(); gleich('„Als Plus“: Feiertag 8 und 6 h obendrauf', [zahl(WEIHNACHT), tag(WEIHNACHT).map(e => e.type).sort()], [[14, 8, 6], ['holiday', 'work']]);
ok('der Feiertag ist jetzt ein eigener Eintrag', !auto().length);
js('fragen').length = 0; eintragen('work', WEIHNACHT, ['16:00', '17:00']); gleich('zweiter Block ist auch Plus, ohne neue Frage', [zahl(WEIHNACHT)[2], js('fragen').length], [7, 0]);
loeschen(tag(WEIHNACHT).find(e => e.type === 'holiday')); gleich('Feiertag geloescht → Arbeit zaehlt wieder gegen das Soll', zahl(WEIHNACHT), [7, 8, -1]);
js('undoDelete()'); gleich('… rueckgaengig → wieder Plus', zahl(WEIHNACHT), [15, 8, 7]);
neu(); js('fragen').length = 0; eintragen('work', '2026-12-29', ['08:00', '14:00']); ok('an einem normalen Tag keine Frage', js('fragen').length === 0);
neu(); D().settings.feiertage = { aus: true }; eintragen('work', WEIHNACHT, ['08:00', '14:00']); eintragen('holiday', WEIHNACHT); gleich('Feiertag von Hand nach der Arbeit: ebenfalls Plus', zahl(WEIHNACHT), [14, 8, 6]);
neu(); lauf(); js('fragen').length = 0; eintragen('school', WEIHNACHT); ok('ein Schultag am Feiertag fragt nicht nach Arbeit', js('fragen').length === 0);
neu(); lauf(); eintragen('school', WEIHNACHT); Object.assign(tag(WEIHNACHT)[0], { schoolSoll: 8, worked: 3, expected: 3, start: '08:00', end: '11:00' }); js('fragen').length = 0; eintragen('work', WEIHNACHT, ['12:00', '18:00']);
gleich('nach kurzem Schultag ebenfalls keine Frage, Rest zaehlt', [js('fragen').length, zahl(WEIHNACHT)], [0, [9, 8, 1]]);
{   // „Als Plus“, dann beide loeschen und nur die Arbeit zurueckholen: die Reihenfolge darf nichts aendern
    const aus = [];
    for (const zuerst of ['work', 'holiday']) {
        neu(); lauf(); eintragen('work', WEIHNACHT, ['08:00', '14:00']); js('fragen').at(-1).ja();
        loeschen(tag(WEIHNACHT).find(e => e.type === zuerst)); loeschen(tag(WEIHNACHT).find(e => !e.autoFeiertag));
        js('restoreSingleTrash')(D().trash.findIndex(t => t.entry.type === 'work')); aus.push(zahl(WEIHNACHT));
    }
    gleich('Papierkorb: beide Reihenfolgen gleich', aus, [[6, 8, -2], [6, 8, -2]]);
}
{
    const nurArbeit = (...weg) => { weg.forEach(t => loeschen(tag(WEIHNACHT).find(e => e.type === t && !e.autoFeiertag))); };
    const holen = typ => js('restoreSingleTrash')(D().trash.findIndex(t => t.entry.type === typ));
    neu(); lauf(); eintragen('work', WEIHNACHT, ['08:00', '14:00']); js('fragen').at(-1).ja();
    const r = w.__kia.ausfuehren([{ id: 'x', daten: { v: 1, art: 'zeit_loeschen', ids: [String(tag(WEIHNACHT).find(e => e.type === 'holiday').id)] } }]); save();
    gleich('KI loescht den Plus-Feiertag', zahl(WEIHNACHT), [6, 8, -2]); r.undo.slice().reverse().forEach(f => f()); save(); gleich('… rueckgaengig', zahl(WEIHNACHT), [14, 8, 6]);
    nurArbeit('work', 'holiday'); holen('work'); gleich('danach Papierkorb wie ohne KI', zahl(WEIHNACHT), [6, 8, -2]);
    neu(); lauf(); eintragen('work', WEIHNACHT, ['08:00', '14:00']); js('fragen').at(-1).ja(); eintragen('work', WEIHNACHT, ['16:00', '18:00']);
    nurArbeit('work', 'work', 'holiday'); js('restoreSingleTrash')(D().trash.findIndex(t => t.entry.start === '16:00')); gleich('nur den zweiten Block geholt: traegt das Soll', zahl(WEIHNACHT), [2, 8, -6]);
    holen('work'); gleich('dazu den ersten: Soll nur einmal', zahl(WEIHNACHT), [8, 8, 0]); holen('holiday'); gleich('dazu den Feiertag: alles Plus', zahl(WEIHNACHT), [16, 8, 8]);
    const DO = '2026-12-10'; neu(); eintragen('school', DO); Object.assign(tag(DO)[0], { schoolSoll: 8, worked: 3, expected: 3, start: '08:00', end: '11:00' }); eintragen('work', DO, ['12:00', '18:00']); gleich('kurzer Schultag', zahl(DO), [9, 8, 1]);
    const s = tag(DO).find(e => e.type === 'school'); delete s.schoolSoll; s.worked = s.expected = 8; js('schultagAbgleichen')(DO, 'primary'); gleich('auf ganzen Tag umgestellt', zahl(DO), [14, 8, 6]);
    loeschen(tag(DO).find(e => e.type === 'work')); loeschen(tag(DO)[0]); holen('work'); gleich('nur die Arbeit geholt: volles Tagessoll, nicht der Rest', zahl(DO), [6, 8, -2]);
    neu(); eintragen('work', DO, ['08:00', '14:00']); js('openEditModal')(tag(DO)[0].id); $('editInpType').innerHTML = '<option value="work">A</option>'; $('editInpExpected').value = '0'; js('saveEditEntry()'); loeschen(tag(DO)[0]); js('undoDelete()');
    gleich('Soll von Hand auf 0: Loeschen und Rueckgaengig aendern nichts', zahl(DO), [6, 0, 6]);
    neu(); lauf(); eintragen('work', WEIHNACHT, ['08:00', '14:00']); js('fragen').at(-1).ja(); js('openEditModal')(tag(WEIHNACHT).find(e => e.type === 'work').id); $('editInpType').innerHTML = '<option value="work">A</option>'; $('editInpExpected').value = '0'; js('saveEditEntry()');
    nurArbeit('work', 'holiday'); holen('work'); gleich('Plus-Arbeit, Soll von Hand auf 0: bleibt 0, auch ohne den Feiertag', zahl(WEIHNACHT), [6, 0, 6]);
    neu(); eintragen('work', DO, ['06:00', '14:00']); eintragen('work', DO, ['18:00', '20:00']); const vor = zahl(DO); loeschen(tag(DO).find(e => e.start === '06:00')); gleich('geteilte Schicht, erster Block weg: der zweite traegt das Soll', zahl(DO), [2, 8, -6]);
    js('undoDelete()'); gleich('… und zurueck', zahl(DO), vor);

    // Soll von Hand auf 0, danach aendert sich der Tag drumherum
    const dialog = (e, aendern = () => {}) => { js('openEditModal')(e.id); $('editInpType').innerHTML = '<option value="work">A</option>'; aendern(); js('saveEditEntry()'); };
    const arbeit = (d = WEIHNACHT) => tag(d).find(e => e.type === 'work');
    const plusNull = () => { neu(); lauf(); eintragen('work', WEIHNACHT, ['08:00', '14:00']); js('fragen').at(-1).ja(); dialog(arbeit(), () => { $('editInpExpected').value = '0'; }); };
    plusNull(); nurArbeit('holiday'); gleich('Soll von Hand 0, nur der Feiertag geloescht: bleibt 0', zahl(WEIHNACHT), [6, 0, 6]);
    plusNull(); dialog(arbeit(), () => { gleich('… das Feld zeigt die 0', $('editInpExpected').value, '0'); }); nurArbeit('work', 'holiday'); holen('work'); gleich('… noch einmal gespeichert, ohne das Soll anzufassen: bleibt 0', zahl(WEIHNACHT), [6, 0, 6]);
    dialog(arbeit(), () => { $('editInpExpected').value = ''; }); gleich('… Feld geleert: die App rechnet wieder', zahl(WEIHNACHT), [6, 8, -2]);
    neu(); lauf(); eintragen('work', WEIHNACHT, ['08:00', '14:00']); js('fragen').at(-1).ja(); js('openEditModal')(arbeit().id); gleich('Gegenprobe: Plus ohne Handarbeit zeigt ein leeres Feld', $('editInpExpected').value, ''); js('closeEditModal()');

    // Der erste Block verschwindet auf anderen Wegen als ueber den Papierkorb
    const DI = '2026-12-08', zwei = () => { neu(); eintragen('work', DO, ['06:00', '14:00']); eintragen('work', DO, ['18:00', '20:00']); }, erster = () => tag(DO).find(e => e.start === '06:00');
    zwei(); dialog(erster(), () => { $('editInpDate').value = DI; js('edDateChanged()'); }); gleich('ersten Block verschoben: beide Tage mit Soll', [zahl(DO), zahl(DI).slice(1, 2)], [[2, 8, -6], [8]]);
    zwei(); const k = w.__kia.ausfuehren([{ id: 'x', daten: { v: 1, art: 'zeit_loeschen', ids: [String(erster().id)] } }]); save(); gleich('KI loescht den ersten Block', zahl(DO), [2, 8, -6]);
    k.undo.slice().reverse().forEach(f => f()); js('dedupeDayExpected()'); save(); gleich('… rueckgaengig', zahl(DO), vor);
    zwei(); eintragen('work', DO, ['21:00', '22:00']); loeschen(erster()); gleich('drei Bloecke, erster weg: der naechste traegt das Soll, nicht der letzte', tag(DO).sort((a, b) => a.start.localeCompare(b.start)).map(e => e.expected), [8, 0]);
    neu(); eintragen('work', DO, ['06:00', '14:00']); eintragen('work', DI, ['18:00', '20:00']); dialog(tag(DI)[0], () => { $('editInpDate').value = DO; js('edDateChanged()'); }); gleich('Arbeit auf einen belegten Tag verschoben: Zusatzzeit', zahl(DO), vor);
    loeschen(erster()); gleich('… dann den anderen Block geloescht: traegt das Soll', zahl(DO), [2, 8, -6]);

    // Nachmittag mit 4 h Soll von Hand, danach der Morgen als Zusatzzeit: loeschen und zurueck muss genau das ergeben
    const nachmittag = () => tag(DO).find(e => e.start === '14:00'), handVier = () => { neu(); eintragen('work', DO, ['14:00', '18:00']); dialog(nachmittag(), () => { $('editInpExpected').value = '4'; }); eintragen('work', DO, ['08:00', '10:00']); };
    handVier(); gleich('Nachmittag mit 4 h Soll von Hand, Morgen dazu', zahl(DO), [6, 4, 2]);
    loeschen(nachmittag()); gleich('… Nachmittag geloescht', zahl(DO), [2, 8, -6]); js('undoDelete()'); gleich('… rueckgaengig: 4 h von Hand gelten wieder', zahl(DO), [6, 4, 2]);
    loeschen(nachmittag()); holen('work'); gleich('… aus dem Papierkorb genauso', zahl(DO), [6, 4, 2]);
    handVier(); const k4 = w.__kia.ausfuehren([{ id: 'z', daten: { v: 1, art: 'zeit_loeschen', ids: [String(nachmittag().id)] } }]); save(); gleich('… KI loescht den Nachmittag', zahl(DO), [2, 8, -6]);
    k4.undo.slice().reverse().forEach(f => f()); js('dedupeDayExpected()'); save(); gleich('… KI rueckgaengig', zahl(DO), [6, 4, 2]);

    // Ein Tag ohne Soll ist abgeschlossen: spaeter geaenderte Sollstunden fassen ihn nicht an
    const ohneTag = () => { neu(); D().settings.hours[4] = 0; eintragen('work', DO, ['08:00', '14:00']); dialog(tag(DO)[0], () => { $('editInpExpected').value = '4'; }); eintragen('work', DO, ['16:00', '18:00']); };
    ohneTag(); loeschen(tag(DO).find(e => e.start === '08:00')); gleich('Tag ohne Soll, erster Block weg', zahl(DO), [2, 0, 2]);
    D().settings.hours[4] = 8; save(); gleich('… Sollstunden spaeter geaendert: alter Tag bleibt', zahl(DO), [2, 0, 2]);

    // Kurzer Schultag fuellt den ganzen Tag, ein anderes Geraet verschiebt ihn: die Arbeit traegt wieder das Soll
    const voll = machen => { neu(); eintragen('school', DO); Object.assign(tag(DO)[0], { schoolSoll: 8, worked: 8, expected: 8, start: '08:00', end: '16:00' }); machen(); save();
        const vorher = zahl(DO), sch = Object.assign(JSON.parse(JSON.stringify(tag(DO).find(e => e.type === 'school'))), { date: DI }); sch.timestamp += 1e6; js('p2pSmartMerge')([sch]); return [vorher, zahl(DO)]; };
    gleich('Schule fuellt den Tag, zweites Geraet verschiebt sie', voll(() => eintragen('work', DO, ['17:00', '19:00'])), [[10, 8, 2], [2, 8, -6]]);
    gleich('… Arbeit auf den Tag verschoben', voll(() => { eintragen('work', '2026-12-09', ['17:00', '19:00']); dialog(arbeit('2026-12-09'), () => { $('editInpDate').value = DO; js('edDateChanged()'); }); }), [[10, 8, 2], [2, 8, -6]]);
    gleich('… Arbeit importiert', voll(() => { const r = js('mwlBuildPreview')([['10.12.2026', '2']], { date: 0, hours: 1 }, { expectedFor: () => 8, rest: js('schulTagesRest') })[0]; D().entries.push(Object.assign(r.entry, { id: 77, timestamp: 77 })); }), [[10, 8, 2], [2, 8, -6]]);

    // Hand-0 wieder aufgehoben: danach gilt sie auch nicht mehr, wenn ein Feiertag kommt und geht
    const kommtGeht = () => { eintragen('holiday', WEIHNACHT); js('openEditModal')(arbeit().id); const mit = [...zahl(WEIHNACHT), $('editInpExpected').value]; js('closeEditModal()'); nurArbeit('holiday'); return [mit, zahl(WEIHNACHT)]; };
    plusNull(); nurArbeit('holiday'); dialog(arbeit(), () => { $('editInpExpected').value = ''; }); gleich('Hand-0 geleert, Feiertag kommt und geht', kommtGeht(), [[14, 8, 6, ''], [6, 8, -2]]);
    plusNull(); nurArbeit('holiday'); w.__kia.ausfuehren([{ id: 'y', daten: { v: 1, art: 'zeit_aendern', aenderungen: [{ id: String(arbeit().id), notiz: 'neu' }] } }]); save();
    gleich('KI rechnet das Soll neu, Feiertag kommt und geht', [arbeit().info.includes('neu'), ...kommtGeht()], [true, [14, 8, 6, ''], [6, 8, -2]]);
}

console.log('\n6. Geloescht bleibt geloescht');
neu(); lauf(); loeschen(auto()[0]); ok('weg', !auto().length); save(); lauf(); ok('bleibt weg', !auto().length);
uhr('2027-01-20'); lauf(); gleich('auch Wochen spaeter, Neujahr kommt trotzdem', daten(), [NEUJAHR]);
js('restoreSingleTrash')(0); gleich('aus dem Papierkorb zurueck', daten(), [WEIHNACHT, NEUJAHR]);
neu({ heute: '2027-01-05' }); lauf(); D().settings.feiertage.aus = true; save(); gleich('Schalter aus: weg', daten(), []);
D().settings.feiertage.aus = false; save(); gleich('Schalter an: wieder da', daten(), [WEIHNACHT, NEUJAHR]);
D().entries.length = 0; save(); ok('alles geloescht → nichts taucht von selbst auf', !D().entries.length);
D().entries.push(eintrag('2026-12-02')); save(); gleich('neu angefangen → die Feiertage sind wieder dabei', daten(), [WEIHNACHT, NEUJAHR]);

console.log('\n7. Bearbeiten macht ihn zum eigenen Eintrag');
neu(); lauf(); js('openEditModal')(auto()[0].id); $('editInpNotes').value = 'Feiertag | bei Oma'; js('saveEditEntry()');
const e7 = tag(WEIHNACHT)[0];
ok('Kennzeichen steht auf false, nicht geloescht (P2P mischt Felder)', e7.autoFeiertag === false && /Oma/.test(e7.info) && e7.timestamp > 0, JSON.stringify(e7));
save(); ok('bleibt stehen', tag(WEIHNACHT).length === 1 && /Oma/.test(tag(WEIHNACHT)[0].info));
neu(); lauf(); js('openEditModal')(auto()[0].id); $('editInpType').innerHTML = '<option value="work">A</option>'; $('editInpType').value = 'work'; $('editInpHours').value = '6'; $('editInpExpected').value = ''; js('saveEditEntry()');
gleich('zu Arbeit umgestellt: gegen das Soll', [tag(WEIHNACHT)[0].type, zahl(WEIHNACHT)], ['work', [6, 8, -2]]);
neu(); D().entries.push(eintrag('2026-12-22', 'work', 6, 8)); lauf(); js('openEditModal')(tag('2026-12-22')[0].id); $('editInpType').innerHTML = '<option value="work">A</option>'; $('editInpDate').value = WEIHNACHT; $('editInpExpected').value = ''; js('saveEditEntry()');
gleich('Arbeit auf den Feiertag verschoben: gegen das Soll', [auto().length, zahl(WEIHNACHT)], [0, [6, 8, -2]]);
const DI = '2026-12-22';
neu(); lauf(); D().entries.push(eintrag(DI, 'work', 6, 8)); js('openEditModal')(auto()[0].id); $('editInpType').innerHTML = '<option value="holiday">F</option>'; $('editInpDate').value = DI; $('editInpExpected').value = ''; js('saveEditEntry()');
gleich('Feiertag auf einen Arbeitstag verschoben: wie von Hand eingetragen', zahl(DI), [14, 8, 6]);
js('openEditModal')(tag(DI).find(e => e.type === 'holiday').id); $('editInpType').innerHTML = '<option value="holiday">F</option>'; $('editInpExpected').value = '0'; js('saveEditEntry()');
gleich('Feiertag auf 0 h gesetzt: Arbeit zaehlt wieder gegen das Soll', zahl(DI), [6, 8, -2]);
neu(); D().entries.push(eintrag(DI, 'work', 6, 0), eintrag(DI, 'holiday', 8, 8)); js('openEditModal')(tag(DI).find(e => e.type === 'holiday').id); $('editInpType').innerHTML = '<option value="holiday">F</option>'; $('editInpExpected').value = '0'; js('saveEditEntry()');
gleich('… auch bei Eintraegen aus einer aelteren Fassung', zahl(DI), [6, 8, -2]);
neu(); lauf(); D().entries.push(eintrag(WEIHNACHT, 'work', 6, 0)); js('schultagAbgleichen')(WEIHNACHT, 'primary', 8); ok('Soll-Abgleich laesst sich vom automatischen Eintrag nicht aufhalten', tag(WEIHNACHT).find(e => e.type === 'work').expected === 8);

console.log('\n8. Import und KI-Assistent');
neu(); lauf();
js('_mwlImport').mapping = { date: 0, hours: 1 }; js('_mwlImport').body = [['25.12.2026', '6']];
js('(() => { for (const n of ["mwlImportRenderPreview", "mwlImportGoto", "mwlImportError", "closeImportWizard"]) eval(n + " = function () {}"); })()');
{
    const bau = funktion(lies('components/import/import.js'), '    const bestehend = new Set();', '\n    mwlImportError');
    const v = js('(() => { const jobId = "primary", defaultType = "work"; ' + bau.replace('\n    mwlImportError', '') + '; return _mwlImport.preview; })()');
    ok('der automatische Tag gilt nicht als doppelt', v.length === 1 && v[0].ok && v[0].take && !v[0].dublette, JSON.stringify(v));
    js('mwlImportApply()'); gleich('importierte Arbeit ersetzt ihn', [auto().length, zahl(WEIHNACHT)], [0, [6, 8, -2]]);
    js('mwlImportUndo()'); gleich('Import rueckgaengig → Feiertag wieder da', [daten(), zahl(WEIHNACHT)], [[WEIHNACHT], [8, 8, 0]]);
    const MI = '2026-12-09', holeZwei = () => { neu(); js('_mwlImport').body = [['09.12.2026', '6'], ['09.12.2026', '2']];
        js('(() => { const jobId = "primary", defaultType = "work"; ' + bau.replace('\n    mwlImportError', '') + '; _mwlImport.preview.forEach(r => { r.take = true; }); })()'); js('mwlImportApply()'); };
    holeZwei(); gleich('zwei Zeilen an einem Tag importiert: Soll einmal', zahl(MI), [8, 8, 0]);
    loeschen(tag(MI).find(e => e.worked === 6)); gleich('die erste geloescht: die zweite traegt das Soll', zahl(MI), [2, 8, -6]);
    holeZwei(); eintragen('work', MI, ['18:00', '21:00']); gleich('dazu selbst etwas eingetragen: Zusatzzeit', zahl(MI), [11, 8, 3]);
    js('mwlImportUndo()'); gleich('Import zurueckgenommen: der eigene Eintrag traegt das Soll', zahl(MI), [3, 8, -5]);
}
{
    const K = w.__kia, auftrag = (art, rest) => ({ id: art, daten: { v: 1, art, ...rest } }), z = { pause_min: null, stunden: null, notiz: '', von: '', bis: '' };
    const zurueck = r => { r.undo.slice().reverse().forEach(f => f()); save(); };
    neu(); lauf();
    let r = K.ausfuehren([auftrag('zeit', { eintraege: [{ ...z, datum: WEIHNACHT, art: 'arbeit', stunden: 6 }] })]); save();
    gleich('KI traegt Arbeit ein: kein Doppel, gegen das Soll', [r.z.neu, r.z.doppelt, zahl(WEIHNACHT)], [1, 0, [6, 8, -2]]);
    zurueck(r); gleich('rueckgaengig → Feiertag wieder da', [daten(), zahl(WEIHNACHT)], [[WEIHNACHT], [8, 8, 0]]);
    r = K.ausfuehren([auftrag('zeit_aendern', { aenderungen: [{ id: String(auto()[0].id), art: 'arbeit', stunden: 6 }] })]); save();
    gleich('KI aendert ihn zu Arbeit: bleibt als eigener Eintrag', [tag(WEIHNACHT).length, tag(WEIHNACHT)[0].type, tag(WEIHNACHT)[0].autoFeiertag, zahl(WEIHNACHT)], [1, 'work', false, [6, 8, -2]]);
    ok('mit neuem Zeitstempel, sonst verliert die Aenderung beim Abgleich', tag(WEIHNACHT)[0].timestamp > 1e12);
    zurueck(r); ok('rueckgaengig → wieder der automatische', auto(WEIHNACHT).length === 1 && tag(WEIHNACHT).length === 1);
    r = K.ausfuehren([auftrag('zeit_loeschen', { ids: [String(auto()[0].id)] })]); save(); ok('KI loescht ihn → bleibt weg', !tag(WEIHNACHT).length);
    zurueck(r); ok('rueckgaengig → wieder da', auto(WEIHNACHT).length === 1 && !D().trash.length);
}

console.log('\n9. Zweites Geraet');
neu(); lauf(); const A = JSON.parse(JSON.stringify(D().entries));
neu(); D().entries = A.filter(e => !e.autoFeiertag); lauf(); js('p2pSmartMerge')(A); ok('beide haben ihn → bleibt einer', tag(WEIHNACHT).length === 1);
const bearbeitet = Object.assign({}, A.find(e => e.autoFeiertag), { type: 'work', worked: 6, expected: 8, diff: -2, autoFeiertag: false, timestamp: 1766650000000 });
js('p2pSmartMerge')([bearbeitet]); gleich('dort zu Arbeit gemacht → hier auch, und sie bleibt', [tag(WEIHNACHT).length, zahl(WEIHNACHT)], [1, [6, 8, -2]]);
neu(); lauf(); js('p2pSmartMerge')([eintrag(WEIHNACHT, 'work', 6, 8)]); gleich('dort gearbeitet → Feiertag weicht', zahl(WEIHNACHT), [6, 8, -2]);
neu(); lauf(); loeschen(auto()[0]); js('p2pSmartMerge')(A); ok('hier geloescht → kommt nicht zurueck', !auto().length);
w.localStorage.setItem('tg_pro_data_backups', JSON.stringify([{ ts: 5, data: { entries: A } }])); js('mergeBackup')(5); ok('auch nicht ueber ein altes Backup', !auto().length);
uhr('2027-06-30'); save(); js('p2pSmartMerge')(A); ok('auch ein halbes Jahr spaeter nicht', !auto(WEIHNACHT).length, daten().join());
neu(); lauf(); w.localStorage.setItem('tg_pro_data_backups', JSON.stringify([{ ts: 6, data: { entries: [bearbeitet] } }])); js('mergeBackup')(6); gleich('Backup mit bearbeitetem Feiertag ersetzt den automatischen', [tag(WEIHNACHT).length, zahl(WEIHNACHT)], [1, [6, 8, -2]]);
neu(); D().entries.push(eintrag(WEIHNACHT, 'work', 6, 8)); js('p2pSmartMerge')([Object.assign({}, A.find(e => e.autoFeiertag), { autoFeiertag: false, timestamp: 1766650000000 })]); gleich('hier gearbeitet, dort eigener Feiertag: Plus wie im Formular', zahl(WEIHNACHT), [14, 8, 6]);
{   // Plus auf beiden Geraeten, A verschiebt den Feiertag, B aendert danach nur die Notiz
    const F = eintrag(WEIHNACHT, 'holiday', 8, 8), P = eintrag(WEIHNACHT, 'work', 6, 0, { sollAnderswo: true }), kopie = x => JSON.parse(JSON.stringify(x));
    const geraet = e => { neu(); D().entries.push(...kopie(e)); return kopie(D().entries.filter(x => x.date >= '2026-12-20')); };
    let a = geraet([Object.assign(kopie(F), { date: '2026-12-22', timestamp: F.timestamp + 5000 }), Object.assign(kopie(P), { expected: 8, diff: -2, sollAnderswo: false, timestamp: F.timestamp + 5000 })]);
    let b = geraet([F, Object.assign(kopie(P), { info: 'neu', timestamp: F.timestamp + 9000 })]); const verlauf = [];
    for (let i = 0; i < 3; i++) {
        const setzen = (ich, er) => { neu(); D().settings.feiertage = { aus: true }; D().entries.push(...kopie(ich)); js('p2pSmartMerge')(kopie(er)); return kopie(D().entries.filter(x => x.date >= '2026-12-20')); };
        const a2 = setzen(a, b); b = setzen(b, a2); a = a2; for (const g of [a, b]) verlauf.push(g.filter(e => e.date === WEIHNACHT).map(e => [e.worked, e.expected, e.diff]));
    }
    gleich('verschobener Feiertag + Notiz: beide Geraete einig, drei Runden stabil', [...new Set(verlauf.map(v => JSON.stringify(v)))], ['[[6,8,-2]]']);
}
{   // aeltere Fassung auf dem anderen Geraet: kennt sollAnderswo nicht, hat das Soll von Hand auf 6 gesetzt
    neu(); const P = eintrag(WEIHNACHT, 'work', 6, 0, { sollAnderswo: true }); D().entries.push(P);
    const R = Object.assign(JSON.parse(JSON.stringify(P)), { expected: 6, diff: 0, timestamp: P.timestamp + 5000 }); delete R.sollAnderswo;
    js('p2pSmartMerge')([R]); gleich('Soll von Hand vom anderen Geraet bleibt stehen', zahl(WEIHNACHT), [6, 6, 0]);
}
neu(); lauf(); js('p2pSmartMerge')([eintrag(WEIHNACHT, 'work', 6, 8), eintrag(WEIHNACHT, 'holiday', 8, 8)]); gleich('Altbestand trifft nur auf den automatischen: bleibt auch', zahl(WEIHNACHT), [14, 16, -2]);
neu(); js('p2pSmartMerge')([eintrag('2026-12-08', 'school', 8, 8), eintrag('2026-12-08', 'work', 4, 8)]); gleich('Altbestand vom anderen Geraet bleibt unveraendert', zahl('2026-12-08'), [12, 16, -4]);
neu({ heute: '2027-04-30' }); js('p2pSmartMerge')(A); gleich('neues Geraet bekommt aeltere Feiertage mit', daten().filter(d => d < '2027'), [WEIHNACHT]);
neu(); lauf(); D().entries.push(Object.assign({}, auto()[0], { id: 5, jobId: 'fremd' })); save(); gleich('unbekannter Job vom anderen Geraet: trotzdem nur einer', zahl(WEIHNACHT), [8, 8, 0]);

console.log('\n10. Zwei Jobs');
const J2 = { id: 'job_2', name: 'Neben', hours: [0, 4, 4, 4, 4, 4, 0] };
neu({ jobs: [J2] }); lauf(); gleich('Nebenjob ohne Eintraege bekommt keinen', auto().map(e => e.jobId), ['primary']);
D().entries.push(eintrag('2026-12-02', 'work', 4, 4, { jobId: 'job_2' })); save(); gleich('mit Eintraegen seinen eigenen', auto().map(e => [e.jobId, e.worked]).sort(), [['job_2', 4], ['primary', 8]]);
ok('verschiedene ids', new Set(auto().map(e => e.id)).size === 2);
D().entries.push(eintrag(WEIHNACHT, 'work', 4, 4, { jobId: 'job_2' })); save(); gleich('Arbeit im Nebenjob laesst den Hauptjob stehen', auto().map(e => e.jobId), ['primary']);
js('fragen').length = 0; js('removeJob')('job_2'); js('fragen').forEach(f => f.ja()); ok('Job geloescht: kein zweiter Feiertag beim Hauptjob', auto(WEIHNACHT).length <= 1 && tag(WEIHNACHT).filter(e => e.type === 'holiday').length <= 1, JSON.stringify(tag(WEIHNACHT)));
neu({ jobs: [J2] }); D().entries.push(eintrag('2026-12-02', 'work', 4, 4, { jobId: 'job_2' })); lauf(); D().entries.reverse(); js('fragen').length = 0; js('removeJob')('job_2'); ok('die Rueckfrage zaehlt nur eigene Eintraege', /^1 /.test(js('fragen')[0].m), js('fragen')[0].m); js('fragen').forEach(f => f.ja());
gleich('auch wenn beide automatisch waren: 8 statt 12 h', zahl(WEIHNACHT), [8, 8, 0]);
{
    neu({ jobs: [J2] });
    const kurz = (job, soll, std) => eintrag('2026-12-08', 'school', std, std, { jobId: job, schoolSoll: soll });
    gleich('kurzer Schultag in zwei Jobs: jeder hat seinen Rest', [js('betriebFehltNoch')([kurz('primary', 8, 3), kurz('job_2', 4, 4)]), js('betriebFehltNoch')([kurz('primary', 8, 3), eintrag('2026-12-08', 'work', 5, 5), kurz('job_2', 4, 1)]), js('betriebFehltNoch')([kurz('primary', 8, 3), eintrag('2026-12-08', 'work', 4, 4, { jobId: 'job_2' })])], [5, 3, 5]);
}
neu({ jobs: [J2] }); lauf(); eintragen('work', WEIHNACHT, ['08:00', '14:00']); js('fragen').at(-1).ja();
js('openEditModal')(tag(WEIHNACHT).find(e => e.type === 'work').id); $('editInpType').innerHTML = '<option value="work">A</option>'; $('editInpJob').innerHTML = '<option value="job_2">N</option>'; $('editInpJob').value = 'job_2'; $('editInpExpected').value = ''; js('saveEditEntry()');
const nj = () => tag(WEIHNACHT).filter(e => e.jobId === 'job_2').map(e => [e.worked, e.expected, e.diff]); gleich('Plus-Arbeit in den Nebenjob verschoben', nj(), [[6, 4, 2]]);
loeschen(tag(WEIHNACHT).find(e => e.jobId === 'job_2')); js('undoDelete()'); gleich('… geloescht und zurueck: Soll des Nebenjobs', nj(), [[6, 4, 2]]);

console.log('\n11. Urlaub buchen');
neu({ heute: '2026-12-30', jobs: [J2] }); D().entries.push(eintrag(WEIHNACHT, 'work', 4, 4, { jobId: 'job_2' }), eintrag('2026-12-24', 'work', 4, 4, { jobId: 'job_2' })); lauf();
js('openVacationPicker')('vacation');
const feld = (n, v) => { const el = w.document.querySelector('[data-vp-range="0"][data-vp-field="' + n + '"]'); el.value = v; el.dispatchEvent(new w.Event('change')); };
feld('start', '2026-12-24'); feld('end', '2026-12-28'); js('fragen').length = 0; $('vpCommit').click();
ok('keine Warnung wegen des automatischen Feiertags oder des Nebenjobs', js('fragen').length === 0, JSON.stringify(js('fragen').map(f => f.m)));
gleich('Feiertag bleibt Feiertag, nur einmal', tag(WEIHNACHT).filter(e => e.jobId !== 'job_2').map(e => e.type), ['holiday']);
ok('Arbeit im Nebenjob ist noch da', D().entries.filter(e => e.jobId === 'job_2').length === 2);
neu({ heute: '2026-12-30' }); lauf(); js('openVacationPicker')('vacation'); $('vpFeiertage').checked = false; $('vpFeiertage').dispatchEvent(new w.Event('change'));
feld('start', '2026-12-24'); feld('end', '2026-12-25'); js('fragen').length = 0; $('vpCommit').click();
gleich('Haken „Feiertage“ aus: ohne Warnung als Urlaub gebucht', [js('fragen').length, tag(WEIHNACHT).map(e => e.type)], [0, ['vacation']]);

console.log('\n12. Dashboard, Serie, Erinnerung');
js(`var DN = { wkOff: 0 }; function dnISO(d) { return toLocalISODate(d); } function dnParse(k) { return new Date(k + 'T00:00:00'); }
    function dnAdd(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; } function dnSoll(d) { return getJobHours('primary', d.getDay()); }
    var DN_GAP_DAYS = 28; ` + ['dnByDate', 'dnTimerState', 'dnMissingDays'].map(n => dnTeil('function ' + n + '(')).join('\n') + '\n' + dn.match(/function dnFirstDate\(\).*\n/)[0] + dn.match(/function dnFreeDays\(\).*\n/)[0]
    + '; Object.assign(window, { dnByDate, dnMissingDays });');
const fehlt = () => w.dnMissingDays(w.dnByDate(), js('new Date("2026-12-30T00:00:00")')).map(d => js('toLocalISODate')(d));
neu(); w.data = D(); ok('Gegenprobe: normale Tage ohne Eintrag fehlen', fehlt().includes('2026-12-23'), fehlt().join());
ok('der Feiertag fehlt nicht, auch ohne Eintrag', !tag(WEIHNACHT).length && !fehlt().includes(WEIHNACHT));
uhr(WEIHNACHT); lauf(); const heuteBy = () => (w.dnByDate()[WEIHNACHT] || []).length;
ok('ohne Stempeluhr zaehlt der Feiertag', heuteBy() === 1); js('timer.running = true'); ok('wer stempelt, arbeitet: nicht obendrauf', heuteBy() === 0);
neu({ erster: '2026-12-23' }); D().entries.push(eintrag('2026-12-24'), eintrag('2026-12-28'), eintrag('2026-12-29'), eintrag('2026-12-30')); lauf();
gleich('Serie: haelt ueber den Feiertag, zaehlt ihn nicht', js('calculateStreak()'), { current: 5, best: 5 });
D().entries = D().entries.filter(e => !e.autoFeiertag); D().settings.feiertage.gesetzt = [WEIHNACHT + '|primary']; gleich('Gegenprobe: ohne ihn reisst sie', js('calculateStreak()').current, 3);
neu({ heute: NEUJAHR, erster: '2026-12-01' }); lauf(); gleich('ein Feiertag allein ist keine Serie', js('calculateStreak()').current, 0);

console.log('\n13. App ueber Nacht offen');
neu({ heute: '2026-12-24' }); save();
const anderer = JSON.parse(w.localStorage.getItem('tg_pro_data')); anderer.entries.push(eintrag('2026-12-23', 'work', 10, 8)); w.localStorage.setItem('tg_pro_data', JSON.stringify(anderer));
Object.defineProperty(w.document, 'hidden', { value: false, configurable: true });
js('feiertageNeuerTag()'); gleich('am selben Tag passiert nichts', [daten(), tag('2026-12-23').length], [[], 0]);
uhr(WEIHNACHT, '07:30'); js('feiertageNeuerTag()');
gleich('am Feiertag: eingetragen, und die Buchung aus dem anderen Tab ist da', [daten(), tag('2026-12-23').length], [[WEIHNACHT], 1]);
const danach = JSON.parse(w.localStorage.getItem('tg_pro_data')).entries; ok('… auch gespeichert', danach.length === 3 && danach.some(e => e.autoFeiertag), danach.length);

console.log(`\n${pass} ok, ${fail} fehlen`);
process.exit(fail ? 1 : 0);
