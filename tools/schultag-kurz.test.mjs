// Kurzer Schultag: Unterricht faellt aus, danach normal im Betrieb (school-rules.js).
//   node tools/schultag-kurz.test.mjs
// Laedt das echte Formular, den echten Bearbeiten-Dialog und die echten Skripte in
// EINEM eval (jsdom gibt jedem eval einen eigenen const/let-Scope). Geprueft wird der
// Tagessaldo ueber alle Wege, auf denen Schule und Arbeit am selben Tag landen:
// gemeinsam, in beiden Reihenfolgen, per Bearbeiten, Loeschen, Wiederherstellen, KI.
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { c ? (pass++, console.log('  ok    ' + n)) : (fail++, console.log('  FEHLT ' + n + (d !== '' ? '  → ' + d : ''))); };
const nah = (n, ist, soll) => ok(n + '  (' + ist + ')', Math.abs(ist - soll) < 1e-6, 'erwartet ' + soll);
const lies = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
const funktion = (src, kopf) => { const a = src.indexOf(kopf); if (a < 0) throw new Error('nicht gefunden: ' + kopf); return src.slice(a, src.indexOf('\n    }\n', a) + 6); };

const html = lies('components/dashboard/dashboard.html');
const modals = lies('components/modals/modals.html');
const fa = html.indexOf('id="inpDate"');
ok('Formular im Markup gefunden', fa > 0 && html.includes('id="schoolDayBox"'));
const ea = modals.indexOf('<div class="modal ed" id="editEntryModal"');
const dialog = modals.slice(ea, modals.indexOf('<!-- WEATHER EXPERIENCE', ea));

const dom = new JSDOM('<!doctype html><html lang="de"><body><div id="view-history"></div>' + html + dialog + '</body></html>',
    { runScripts: 'outside-only', url: 'https://myworklog.de/' });
const w = dom.window;
w.console.log = () => {};   // handleEntry() schreibt jeden Eintrag in die Konsole
Object.defineProperty(w, 'crypto', { value: globalThis.crypto });
const utils = lies('components/core/utils.js');
const trash = lies('components/core/trash.js');
w.eval(`
    var fragen = [], meldungen = [], stimmung = 0;
    var timer = { id: null, start: 0, paused: 0, running: false, log: [], breakTime: 0 };
    var data = { entries: [], trash: [], customEntryTypes: [], settings: { hours: [0, 8, 8, 8, 8, 6, 0], break: { min: [0, 30, 30, 30, 30, 15, 0], thresh: 6 }, vacation: { mode: 'days' }, projects: [] } };
    var editId = null;
    var JOB2 = { id: 'job2', hours: [0, 2, 2, 2, 2, 2, 0] };
    function save() {} function updateUI() {} function renderLists() {} function renderGoalsView() {} function renderHistoryView() {}
    function renderTrashModal() {} function recalculateVacationUsed() {} function saveTimerState() {} function resetTimerUI() {}
    function showCustomMessage(t, m, a) { meldungen.push([t, m, a]); } function showSuccessToast() {}
    function showCustomConfirm(t, m, ja, nein, o) { fragen.push({ t, m, ja, nein, o }); }
    function openMoodSelector() { stimmung++; }
    function mwlLocale() { return 'de-DE'; } function esc(s) { return String(s); }
    function getWeek() { return 1; }
    function getAllEntryTypes() { return [{ id: 'work', label: 'Arbeit' }, { id: 'school', label: 'Berufsschule' }, { id: 'vacation', label: 'Urlaub' }, { id: 'sick', label: 'Krank' }]; }
    function getEntryTypeInfo() { return null; }
    function getTypeIconHTML() { return ''; } function getTypeRgb() { return '1,2,3'; }
    function getJobs() { return [{ id: 'primary', name: 'Haupt' }, JOB2]; }
    function getEntryJobId(e) { return (e && e.jobId) || 'primary'; }
    function getJobHours(j, d) { return (j === 'job2' ? JOB2.hours : data.settings.hours)[d]; }
    function getJobBreak() { return data.settings.break; }
    var formJob = 'primary'; function getFormJobId() { return formJob; }
` + lies('Assets/js/feiertage.js') + '\n' + lies('components/core/vacation-holidays.js') + '\n' + lies('components/dashboard/dashboard.js') + '\n'
  + lies('components/core/school-rules.js') + '\n' + lies('components/core/entry-edit.js') + '\n'
  + funktion(utils, '    function undoDelete()') + '\n' + funktion(trash, '    function restoreSingleTrash(') + '\n'
  + funktion(lies('components/jobs/jobs.js'), '    function recomputeEntryForJob(') + '\n'
  + lies('components/import/import.js') + '\n' + lies('Assets/js/ki-krypto.js') + '\n' + lies('Assets/js/ki-app-briefkasten.js') + '\n' + lies('components/core/ki-assistent.js')
  + '\nwindow.__a = c => eval(c);');
const js = w.__a, $ = id => w.document.getElementById(id);
const glatt = t => t.split('\xa0').join(' '), text = id => glatt($(id).textContent);   // Dauer hat geschuetzte Leerzeichen
const D = js('data');

// ── Werkzeug ──
const DI = '2026-10-20', MI = '2026-10-21', FR = '2026-10-23', SO = '2026-10-25';
const typen = $('inpType');
['work', 'school', 'vacation', 'sick'].forEach(t => { if (![...typen.options].some(o => o.value === t)) { const o = w.document.createElement('option'); o.value = t; typen.appendChild(o); } });
function leer() { D.entries.length = 0; D.trash.length = 0; js('fragen').length = 0; js('meldungen').length = 0; js('stimmung = 0'); js('formJob = "primary"'); uhr += 1000; }
let uhr = 1_790_000_000_000;
w.Date.now = () => (uhr += 10);
function formular(typ, f = {}) {
    $('inpDate').value = f.datum || DI;
    typen.value = typ;
    w.document.querySelector(`input[name="schoolDayMode"][value="${f.schule ? 'kurz' : 'ganz'}"]`).checked = true;
    js('toggleTimeInputs()');
    const [sv, sb, weg] = f.schule || ['', '', ''];
    $('inpSchoolStart').value = sv; $('inpSchoolEnd').value = sb; $('inpSchoolWeg').value = weg ?? '';
    $('inpSchoolTopic').value = f.thema || '';
    const [a, b] = f.zeit || ['', ''];
    $('inpStart').value = a; $('inpEnd').value = b;
    $('inpHours').value = f.stunden || ''; $('inpBreak').value = f.pause ?? ''; $('inpNotes').value = f.notiz || ''; $('inpProject').value = f.projekt || '';
}
function eintragen(typ, f) { formular(typ, f); js('handleEntry()'); }
const tag = (d = DI) => D.entries.filter(e => e.date === d);
const typ = (t, d = DI) => tag(d).filter(e => e.type === t);
const saldo = (d = DI) => tag(d).reduce((s, e) => s + e.diff, 0);
const soll = (d = DI) => tag(d).reduce((s, e) => s + e.expected, 0);
const ist = (d = DI) => tag(d).reduce((s, e) => s + e.worked, 0);

console.log('\n1. Ganzer Schultag bleibt, wie er war');
leer(); eintragen('school', { notiz: 'LF 4' });
nah('zaehlt das Tagessoll', typ('school')[0].worked, 8); nah('Saldo 0', saldo(), 0);
ok('kein Kennzeichen am Eintrag', !('schoolSoll' in typ('school')[0]));
ok('Etikett und Notiz', typ('school')[0].info === 'Berufsschule (ganzer Tag) | LF 4', typ('school')[0].info);
eintragen('school', {});
ok('nochmal eingetragen gibt keinen zweiten Schultag', tag().length === 1);
ok('… und die Notiz bleibt', /LF 4/.test(typ('school')[0].info), typ('school')[0].info);

console.log('\n2. Schule und Betrieb in einem Rutsch');
leer(); eintragen('school', { schule: ['08:00', '11:15', 30], zeit: ['11:45', '16:00'], thema: 'Netzwerke', notiz: 'Server', projekt: 'Halle 3' });
// 3:15 Unterricht + 30 Weg = 3,75 · Betrieb 4,25 ohne Pause (unter 6 h) → genau 8
const s2 = typ('school')[0], a2 = typ('work')[0];
nah('Schule zaehlt Unterricht + Weg', s2.worked, 3.75); nah('Schule: Soll = gezaehlte Zeit', s2.expected, 3.75); nah('Schule: Saldo 0', s2.diff, 0);
nah('Betrieb traegt den Rest', a2.expected, 4.25); nah('Tagessoll steht genau einmal da', soll(), 8); nah('Saldo', saldo(), 0);
ok('Thema bei der Schule, Notiz und Projekt beim Betrieb', /Netzwerke/.test(s2.info) && /Server/.test(a2.info) && a2.project === 'Halle 3' && !s2.project && !/Server/.test(s2.info), s2.info + ' / ' + a2.info);
ok('verschiedene ids', s2.id !== a2.id);
ok('Felder geleert, wieder ganzer Tag', !$('inpSchoolStart').value && $('schoolModeGanz').checked && $('schoolTimeField').hidden);
leer(); eintragen('school', { schule: ['08:00', '09:30', ''], zeit: ['10:00', '17:00'] });
nah('lange Zeit im Betrieb: Pause wird abgezogen', typ('work')[0].worked, 6.5); nah('Saldo 1,5 + 6,5 − 8', saldo(), 0);
leer(); eintragen('school', { schule: ['08:00', '11:15', 30], zeit: ['11:45', '17:00'] });
nah('eine Stunde laenger → +1', saldo(), 1);

console.log('\n3. Nacheinander, beide Reihenfolgen');
leer(); eintragen('school', { schule: ['08:00', '11:15', 30] });
nah('nur Schule: Saldo noch 0, kein Minus am Mittag', saldo(), 0);
nah('es fehlen 4,25 h im Betrieb', js('betriebFehltNoch')(tag()), 4.25);
ok('Meldung nennt die fehlende Zeit', js('meldungen').some(m => /4 h 15 min/.test(glatt(m[1]))), JSON.stringify(js('meldungen')));
eintragen('work', { zeit: ['11:45', '15:45'] });
nah('Arbeit danach: −0,25', saldo(), -0.25); nah('Tag vollstaendig', js('betriebFehltNoch')(tag()), 0); ok('keine Rueckfrage', js('fragen').length === 0);
eintragen('work', { zeit: ['18:00', '19:00'] });
nah('zweiter Block ist Zusatzzeit', typ('work')[1].expected + typ('work')[0].expected, 4.25); nah('Saldo', saldo(), 0.75);
leer(); eintragen('work', { zeit: ['11:45', '16:00'] });
nah('Arbeit zuerst: bis die Schule da ist, fehlt sie', saldo(), -3.75);
eintragen('school', { schule: ['08:00', '11:15', 30] });
nah('Schule nachgetragen → Saldo 0', saldo(), 0); nah('Soll einmal', soll(), 8);

console.log('\n4. Arbeit an einem ganzen Schultag');
leer(); eintragen('school'); js('stimmung = 0'); eintragen('work', { zeit: ['12:00', '16:00'] });
nah('zaehlt als Plus', saldo(), 4);
ok('fragt genau einmal, ob die Schule kuerzer war', js('fragen').length === 1 && /kürzer/.test(js('fragen')[0].t));
ok('dann keine Stimmungsfrage obendrauf', js('stimmung') === 0);
js('fragen')[0].ja();
ok('„Anpassen“ oeffnet den Schultag im kurzen Modus', js('editingEntryId') === typ('school')[0].id && js('edSchuleKurz()') && !$('edSchoolTimes').hidden);
$('edSchoolStart').value = '08:00'; $('edSchoolEnd').value = '11:30'; $('edSchoolWeg').value = '30'; js('edSchuleText()');
ok('Satz nennt Schule 4 h und Rest 4 h', /zählt 4 h\. .*bleiben 4 h/.test(text('editInfoText')), text('editInfoText'));
js('saveEditEntry()');
nah('gespeichert → Saldo 0', saldo(), 0); nah('Soll einmal', soll(), 8);
leer(); eintragen('work', { zeit: ['12:00', '16:00'] }); eintragen('school');
nah('umgekehrt: kein falsches Minus mehr (war −4)', saldo(), 4); ok('fragt auch hier', js('fragen').length === 1);

console.log('\n5. Bearbeiten');
leer(); eintragen('school', { schule: ['08:00', '11:15', 30], zeit: ['11:45', '16:00'], thema: 'Netzwerke' });
const sid = () => typ('school')[0].id, edit = id => js('openEditModal')(id);
edit(sid());
ok('Dialog zeigt Zeiten, Weg und das ganze Tagessoll', $('edSchoolStart').value === '08:00' && $('edSchoolEnd').value === '11:15' && $('edSchoolWeg').value === '30' && $('editInpExpected').value === '8');
$('edSchoolEnd').value = '12:15'; js('saveEditEntry()');
nah('laenger Schule → Betrieb braucht weniger', typ('work')[0].expected, 3.25); nah('Saldo +1', saldo(), 1);
ok('Etikett zieht mit, Thema bleibt', typ('school')[0].info === 'Berufsschule 08:00 - 12:15 (30m Weg) | Netzwerke', typ('school')[0].info);
edit(sid()); $('edSchoolEnd').value = '07:00'; js('saveEditEntry()');
ok('Ende vor Beginn wird abgelehnt, nichts geaendert', typ('school')[0].end === '12:15' && js('meldungen').at(-1)[2] === 'error');
edit(sid()); js('edSchuleModus')('ganz'); js('saveEditEntry()');
nah('auf ganz gestellt: Schule 8', typ('school')[0].worked, 8); nah('Betrieb ist Plus', typ('work')[0].expected, 0);
ok('keine Reste vom kurzen Tag', !('schoolSoll' in typ('school')[0]) && !typ('school')[0].start && typ('school')[0].info === 'Berufsschule (ganzer Tag) | Netzwerke', JSON.stringify(typ('school')[0]));
edit(sid()); js('edSchuleModus')('kurz'); $('edSchoolStart').value = '08:00'; $('edSchoolEnd').value = '11:15'; $('edSchoolWeg').value = '30'; js('saveEditEntry()');
nah('wieder kurz → Saldo 0', saldo(), 0);
edit(typ('work')[0].id); $('editInpEnd').value = '17:00'; js('recalcEditWorked()'); js('saveEditEntry()');
nah('Arbeit verlaengert: Rest-Soll bleibt, +1', saldo(), 1);
edit(sid()); $('editInpDate').value = FR; js('edDateChanged()'); js('saveEditEntry()');
nah('Schule auf Freitag verschoben: dort gilt das Freitagssoll', typ('school', FR)[0].schoolSoll, 6);
nah('… und am Dienstag traegt die Arbeit wieder das ganze Soll', typ('work')[0].expected, 8);
edit(typ('school', FR)[0].id); $('editInpType').value = 'sick'; js('editTypeChanged()'); js('saveEditEntry()');
ok('aus Schule wird krank: Kennzeichen weg', !('schoolSoll' in typ('sick', FR)[0]) && !('schoolWeg' in typ('sick', FR)[0]));

console.log('\n6. Loeschen und zurueckholen');
leer(); eintragen('school', { schule: ['08:00', '11:15', 30], zeit: ['11:45', '16:00'] });
const weg = e => { const i = D.entries.indexOf(e); D.entries.splice(i, 1); D.trash.push({ entry: e, originalIndex: i }); js('schultagNachziehen')(e); };
weg(typ('school')[0]);
nah('Schule geloescht → Arbeit traegt wieder 8', typ('work')[0].expected, 8); nah('Saldo', saldo(), -3.75);
js('undoDelete()');
nah('rueckgaengig → wie vorher', saldo(), 0); nah('Rest', typ('work')[0].expected, 4.25);
weg(typ('school')[0]); js('restoreSingleTrash')(0);
nah('aus dem Papierkorb → wie vorher', saldo(), 0);
ok('utils.js ruft den Abgleich beim echten Loeschen', /data\.trash\.push\(\{ entry: removed[^\n]*\n\s*schultagNachziehen\(removed\)/.test(utils));

console.log('\n7. Grenzfaelle');
leer(); eintragen('school', { schule: ['07:30', '16:30', 30] });
nah('laenger als das Soll: gedeckelt, kein Plus', typ('school')[0].worked, 8); nah('nichts mehr offen', js('betriebFehltNoch')(tag()), 0);
eintragen('work', { zeit: ['17:00', '18:00'] }); nah('Arbeit danach ist dann Plus', saldo(), 1);
leer(); eintragen('school', { schule: ['08:00', '11:00', ''], datum: SO });
ok('Tag ohne Soll: Erklaerung statt Eintrag', tag(SO).length === 0 && js('meldungen').at(-1)[2] === 'error');
leer(); eintragen('school', { schule: ['08:00', '11:15', 30], zeit: ['11:00', '16:00'] });
ok('Ueberschneidung wird gemeldet', tag().length === 0 && /überschneiden/.test(js('meldungen').at(-1)[0]));
leer(); eintragen('school', { schule: ['08:00', '', 30] }); ok('Ende fehlt: nichts gespeichert', tag().length === 0);
leer(); eintragen('school', { schule: ['08:00', '11:15', 30], zeit: ['11:45', ''] }); ok('halbe Betriebszeit: nichts gespeichert', tag().length === 0);
leer(); eintragen('school'); eintragen('school', { schule: ['08:00', '11:15', 30], zeit: ['11:45', '16:00'] });
ok('morgens als ganzer Tag vorgeschlagen → wird angepasst, nicht verdoppelt', typ('school').length === 1); nah('Saldo', saldo(), 0);
leer(); eintragen('school', { schule: ['08:00', '11:15', 30] }); js('formJob = "job2"'); eintragen('work', { zeit: ['18:00', '20:00'] });
nah('zweiter Job hat sein eigenes Soll', typ('work')[0].expected, 2);
leer(); js('formJob = "job2"'); eintragen('school', { schule: ['08:00', '09:00', ''] }); eintragen('work', { zeit: ['10:00', '17:30'] });
tag().forEach(e => { e.jobId = 'primary'; js('recomputeEntryForJob')(e); }); js('schultagAbgleichen')(DI, 'primary');
nah('Zweitjob geloescht: Tag zaehlt gegen das Soll des Hauptjobs', soll(), 8); nah('Saldo 1 + 7 − 8', saldo(), 0);
leer(); eintragen('school', { schule: ['08:00', '11:15', 30] }); D.settings.hours[2] = 7; eintragen('work', { zeit: ['11:45', '16:00'] });
nah('Sollstunden danach geaendert: der Tag behaelt seins', soll(), 8); D.settings.hours[2] = 8;
leer(); eintragen('school', { schule: ['08:00', '11:15', 30] }); formular('school', { datum: MI, schule: ['', '', ''] }); js('toggleTimeInputs()');
ok('Beginn und Weg vom letzten Mal vorbelegt, Ende nicht', $('inpSchoolStart').value === '08:00' && $('inpSchoolWeg').value === '30' && !$('inpSchoolEnd').value);
leer(); D.entries.push({ id: 1, date: DI, type: 'school', worked: 8, expected: 8, diff: 0, info: 'Keine Berufsschule (Regulär) |' }, { id: 2, date: DI, type: 'work', worked: 4, expected: 0, diff: 4, start: '12:00', end: '16:00' });
const vorher = JSON.stringify(D.entries); js('dedupeDayExpected()');
ok('Altbestand aendert sich nicht von selbst', JSON.stringify(D.entries) === vorher);

console.log('\n8. Anzeige im Formular');
leer(); formular('school');
ok('ganzer Tag: keine Zeitfelder', $('entryTimeField').hidden && $('schoolTimeField').hidden && !$('schoolDayBox').hidden && $('schoolDaySum').hidden);
formular('school', { schule: ['08:00', '11:15', 30] }); js('updateEntryDuration()');
ok('kurz: beide Zeiten, umbenannt', !$('entryTimeField').hidden && !$('schoolTimeField').hidden && $('entryTimeLabel').textContent === 'Im Betrieb' && !$('inpStart').disabled);
ok('Satz nennt, was zaehlt und fehlt', /zählt 3 h 45 min\. Im Betrieb fehlen noch 4 h 15 min/.test(text('schoolDaySum')), text('schoolDaySum'));
$('inpStart').value = '11:45'; js('updateEntryDuration()');
ok('mit Beginn: Feierabend', /bis 16:00 Uhr/.test(text('schoolDaySum')), text('schoolDaySum'));
$('inpEnd').value = '17:00'; js('updateEntryDuration()');
ok('mit beiden: Summe und Saldo', /9 h von 8 h, Saldo \+1 h/.test(text('schoolDaySum')), text('schoolDaySum'));
formular('work'); ok('Arbeit: alles wie vorher', $('schoolDayBox').hidden && !$('entryTimeField').hidden && $('entryTimeLabel').textContent === 'Zeitraum' && $('schoolTopicField').hidden);

console.log('\n9. KI-Assistent und Import');
const A = w.__kia, auftrag = (art, rest) => ({ id: art + Math.random(), daten: { v: 1, art, ...rest } });
const leerZeile = { pause_min: null, stunden: null, notiz: '' };
for (const dreh of [false, true]) {
    leer();
    const zwei = [{ ...leerZeile, datum: DI, art: 'schule', von: '08:00', bis: '11:15', mit_betrieb: true, weg_min: 30, notiz: 'Netzwerke' }, { ...leerZeile, datum: DI, art: 'arbeit', von: '11:45', bis: '16:00' }];
    const r = A.ausfuehren([auftrag('zeit', { eintraege: dreh ? zwei.reverse() : zwei })]);
    ok('beide Eintraege angelegt' + (dreh ? ' (Arbeit zuerst)' : ''), r.z.neu === 2 && r.z.doppelt === 0, JSON.stringify(r.z));
    nah('Saldo', saldo(), 0); nah('Soll', soll(), 8);
}
let r = A.ausfuehren([auftrag('zeit', { eintraege: [{ ...leerZeile, datum: DI, art: 'arbeit', von: '18:00', bis: '19:00' }] })]);
ok('noch eine Arbeit am selben Tag ist ein Doppel wie bisher', r.z.doppelt === 1);
const bild = () => JSON.stringify(tag().slice().sort((a, b) => a.id - b.id));
let vor = bild();
r = A.ausfuehren([auftrag('zeit_aendern', { aenderungen: [{ id: String(typ('school')[0].id), bis: '12:15' }] })]);
nah('Unterricht laenger → Rest kleiner', typ('work')[0].expected, 3.25); nah('bleibt kurzer Schultag', typ('school')[0].schoolSoll, 8);
r.undo.slice().reverse().forEach(f => f()); ok('rueckgaengig stellt beide Eintraege her', bild() === vor, bild());
r = A.ausfuehren([auftrag('zeit_aendern', { aenderungen: [{ id: String(typ('school')[0].id), mit_betrieb: false }] })]);
ok('wieder ganzer Schultag', typ('school')[0].worked === 8 && !typ('school')[0].start && typ('work')[0].expected === 0, JSON.stringify(typ('school')[0]));
r.undo.slice().reverse().forEach(f => f());
r = A.ausfuehren([auftrag('zeit_loeschen', { ids: [String(typ('school')[0].id)] })]);
nah('Schule geloescht → Arbeit 8', typ('work')[0].expected, 8);
r.undo.slice().reverse().forEach(f => f()); ok('rueckgaengig', bild() === vor, bild());
leer(); eintragen('school', { schule: ['08:00', '11:15', 30] });
const imp = js('mwlBuildPreview')([[DI, '11:45', '16:00', '', '', '', '']], js('mwlAnalyzeRows')([['Datum', 'Von', 'Bis', 'Stunden', 'Pause', 'Typ', 'Notiz'], [DI, '11:45', '16:00', '', '', '', '']]).mapping,
    { jobId: 'primary', defaultType: 'work', expectedFor: js('mwlExpectedFor'), rest: js('schulTagesRest') });
nah('Import nach kurzem Schultag traegt den Rest', imp[0].entry.expected, 4.25);

console.log('\n10. Gegenprobe');
leer(); eintragen('school', { schule: ['08:00', '11:15', 30] }); delete typ('school')[0].schoolSoll; eintragen('work', { zeit: ['11:45', '16:00'] });
ok('ohne Kennzeichen waere alles Plus — die Pruefung oben misst also wirklich die Regel', Math.abs(saldo() - 4.25) < 1e-6, saldo());

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
