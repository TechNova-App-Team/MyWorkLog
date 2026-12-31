// Prüft, was der Assistent aus einer Aufzählung ohne Tage macht (Meldung des Nutzers 22.12.2026, KW 51:
// Donnerstag war Wort für Wort Montag, Freitag Dienstag, „ERM Modell bei AuEP“ stand unter WISO, und über
// fünf vollen Tagen hieß es „Bei den leeren Tagen habe ich nichts hinzugefügt“).
//
//   node tools/ais-chat-woche.test.mjs
import { readFileSync } from 'node:fs';
import { runInContext } from 'node:vm';
import { ladeEngine, pruefrahmen } from './berichtsheft-laden.mjs';

const t = pruefrahmen();
const CHAT = readFileSync(new URL('../Assets/js/berichtsheft/ais-chat.js', import.meta.url), 'utf8').split('\r\n').join('\n');
function frisch(vorwissen) {
    const e = ladeEngine({ speicher: vorwissen ? { bh_vorwissen_v1: JSON.stringify({ text: vorwissen }) } : {} });
    runInContext(CHAT, e.sandbox, { filename: 'ais-chat.js' });
    e.AIStudio.init();
    return e.sandbox.AISChat._intern;
}
const VORWISSEN = 'Schultag: Netzwerktechnik, C++-Programmierung, Wirtschafts- und Sozialkunde.\nBetrieb: Rocketmedia mit Electron und SAP UI5.';
const I = frisch(VORWISSEN);
const TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
const MELDUNG = 'Gut so brauche KW 51, bin dir aber ehrlich keinen blassen schimmer was ich gemacht habe an sich hab ich bissl RocketInfo gemacht, Elo Rechnungen und Lieferscheine, Drucker repariert, dann das Archiv noch aussortiert und die 2016 Ordner weggeschmissen joa des wars, Mittwoch war Schule ansonsten an den anderen Tagen Arbeit, in der Schule haben wir IT Systeme rausbekommen beim Block haben englisch referate angeschaut und noch ERM Modell geübt bei AuEP';

const schule = (thema, entries) => ({ schule: true, thema, entries });
// woche([['a'], …]) → Entwurf nach dem Zusammenführen, wie senden() ihn weitergibt.
function lauf(text, tage, opt = {}) {
    const alt = opt.alt || I.leererEntwurf();
    const days = tage.map((x, i) => Array.isArray(x) ? { day: TAGE[i], entries: x } : { day: TAGE[i], ...x });
    const zus = I.entwurfZusammenfuehren(alt, days, 'stichpunkte', null);
    return I.wocheAufraeumen(alt, zus.entwurf, zus.geaendert, text, text, 'frei' in opt ? opt.frei : I.freieAufzaehlung(text));
}
const zeilen = (a) => a.entwurf.tage.map(x => x.entries);
const anzahl = (a, wort) => zeilen(a).flat().filter(z => z.includes(wort)).length;

t.gruppe('Was ist eine Aufzählung ohne Tage?');
const ja = [MELDUNG,
    'KW 51: Beamer im Besprechungsraum aufgehängt und zwei Notebooks neu aufgesetzt, Mittwoch Berufsschule Englisch',
    'Drucker repariert, Archiv aussortiert, Kabel gezogen',
    'Mittwoch Schule, ansonsten Drucker repariert, Archiv aussortiert',
    'kabel gezogen, server neu gestartet, mittwoch war schule', 'Kasse, Warenannahme, Beratung, Mittwoch Berufsschule'];
const nein = ['Mittwoch Schule, Englisch und Mathe', 'mittwoch war doch schule: subnetting geübt, VLANs besprochen',
    'Freitag krank, Mittwoch Schule', 'KW 51 schreib mir die woche mit standard sachen, mittwoch schule',
    'mittwoch war schule mit IT-Systeme, sonst die ganze woche nur PCs ausgepustet',
    'mo laptops eingerichtet di helpdesk tickets mi netzwerkdose gemessen do patchday fr switch getauscht',
    'Montag Drucker repariert, Kabel gezogen', 'do drucker repariert, kabel gezogen',
    'kürzer, ohne Fettdruck und in Stichpunkten', 'nur PCs ausgepustet', 'Drucker repariert',
    'passt so, danke', 'danke dir, super', 'ja genau, das war falsch', 'Drucker repariert, danke',
    'in der Schule hatten wir Englisch, Mathe und Netzwerktechnik', 'was kannst du, und wie geht das?'];
t.ok(ja.every(s => I.freieAufzaehlung(s)), 'Aufzählungen werden erkannt', ja.filter(s => !I.freieAufzaehlung(s)));
t.ok(nein.every(s => !I.freieAufzaehlung(s)), 'Tag genannt, Schulfächer, Auffüllen, Umbauwunsch bleiben außen vor', nein.filter(s => I.freieAufzaehlung(s)));

t.gruppe('Welche Tage sich ändern dürfen');
t.ok(I.erlaubteTage(ja[1], null, []) === null, 'Tätigkeiten vor „Mittwoch Schule“ dürfen an die anderen Tage (vorher nur Mittwoch: sie fielen weg)');
t.ok(JSON.stringify(I.erlaubteTage(nein[0], null, [])) === '[2]', 'Gegenprobe: „Mittwoch Schule, Englisch und Mathe“ bleibt am Mittwoch');
t.ok(JSON.stringify(I.erlaubteTage(nein[7], null, [])) === '[3]', 'Gegenprobe: „do …“ bleibt am Donnerstag');

t.gruppe('Jede Tätigkeit einmal (der gemeldete Fall)');
const A = ['**Rocketmedia**-Tool weiterentwickelt', '- Backend-Funktionen in Electron ergänzt', '**ELO**-Rechnungen und Lieferscheine bearbeitet'];
const B = ['**Drucker** repariert', '- Defekte Komponente ausgetauscht', '**Archiv** aussortiert', '- Ordner aus 2016 entsorgt'];
const S = schule('IT-Systeme, Wirtschafts- und Sozialkunde', ['IT-Systeme im Unterricht behandelt', 'Wirtschafts- und Sozialkunde: ERM-Modell geübt']);
const fall = lauf(MELDUNG, [A, B, S, A, B]);
t.ok(fall.verschoben, 'die Kopien werden bemerkt');
for (const w of ['Rocketmedia', 'ELO', 'Drucker', 'Archiv']) t.ok(anzahl(fall, w) === 1, w + ' steht genau einmal', zeilen(fall));
t.ok([0, 1, 3, 4].every(i => zeilen(fall)[i].length > 0), 'alle vier Arbeitstage haben etwas', zeilen(fall));
t.ok(anzahl(fall, 'Komponente') === 0 && anzahl(fall, 'Backend') === 0, 'erfundene Unterpunkte sind weg', zeilen(fall));
t.ok(anzahl(fall, '2016') === 1, 'der Unterpunkt aus seinen Worten bleibt', zeilen(fall));
t.ok(fall.entwurf.tage[2].schoolTopic === 'IT-Systeme', 'WISO kommt aus dem Vorwissen, nicht von ihm → raus aus dem Thema', fall.entwurf.tage[2].schoolTopic);
t.ok(zeilen(fall)[2][1] === 'ERM-Modell geübt', '… und vor dem Eintrag', zeilen(fall)[2]);
const mitFach = lauf('Drucker repariert, Archiv aussortiert, Mittwoch Schule Wirtschafts- und Sozialkunde', [['Drucker repariert'], ['Archiv aussortiert'], schule('Wirtschafts- und Sozialkunde', ['Wirtschafts- und Sozialkunde: Tarifrecht']), [], []]);
t.ok(mitFach.entwurf.tage[2].schoolTopic === 'Wirtschafts- und Sozialkunde', 'Gegenprobe: nennt er das Fach, bleibt es', mitFach.entwurf.tage[2].schoolTopic);

t.gruppe('Was nicht angefasst wird');
const taeglich = lauf('Mittwoch Schule, sonst die ganze Woche Kasse', [['Kasse'], ['Kasse'], schule('Deutsch', ['Deutsch']), ['Kasse'], ['Kasse']]);
t.ok(!taeglich.verschoben && anzahl(taeglich, 'Kasse') === 4, '„die ganze Woche“ bleibt an jedem Tag', zeilen(taeglich));
const nurEins = lauf('mach mit den standard sachen voll', [['Kasse'], ['Kasse'], ['Kasse'], ['Kasse'], ['Kasse']]);
t.ok(!nurEins.verschoben && anzahl(nurEins, 'Kasse') === 5, 'gefüllte Woche mit nur einer Tätigkeit bleibt voll', zeilen(nurEins));
const knapp = lauf('mach mit den standard sachen voll', [['Kasse'], ['Kasse'], ['Lager', 'Regale', 'Inventur'], ['Beratung'], ['Preise']]);
t.ok(zeilen(knapp).every(x => x.length > 0), 'beim Auffüllen entsteht nie ein leerer Tag', zeilen(knapp));
const gleich = lauf('mach mit den standard sachen voll', [['**Helpdesk**', '- Passwort'], ['**Helpdesk**', '- Drucker'], ['Backup'], ['Patchday'], ['Doku', 'Lager']]);
t.ok(anzahl(gleich, 'Helpdesk') === 2 && anzahl(gleich, '- Drucker') === 1, 'gleiche Überschrift, andere Unterpunkte: beides bleibt', zeilen(gleich));
const alt = I.leererEntwurf(); alt.tage[0].entries = ['Drucker repariert'];
const sein = lauf('Drucker repariert, Archiv aussortiert', [['Drucker repariert'], ['Drucker repariert'], ['Archiv aussortiert'], [], []], { alt });
t.ok(zeilen(sein)[0][0] === 'Drucker repariert', 'ein Tag, der schon Text hatte, bleibt wie er war', zeilen(sein));
t.ok(!lauf('gestern Drucker repariert, Archiv aussortiert', [['Drucker repariert', '- Toner'], [], [], [], []], { frei: null }).entwurf.tage[1].entries.length, 'Datum oder Tag-Knopf: nichts wandert');

t.gruppe('Die Antwort passt zu den Tagen');
const text = I.antwortRichtigstellen('Bei den leeren Tagen habe ich nichts hinzugefügt.', { verschoben: false, leer: [], voll: [0, 1, 2, 3, 4], frei: true });
t.ok(text && !/leer/.test(text), '„leere Tage“ über einer vollen Woche fällt weg', text);
t.ok(I.antwortRichtigstellen('**Mittwoch** steht drin. Montag ist noch leer.', { verschoben: false, leer: [0], voll: [2], frei: true }).includes('noch leer'), 'Gegenprobe: ist Montag leer, bleibt der Satz');
const luecke = I.antwortRichtigstellen('egal', { verschoben: true, leer: [3, 4], voll: [0, 1, 2], frei: true });
t.ok(luecke.includes('**Donnerstag** und **Freitag** sind noch leer'), 'nach dem Umverteilen nennt sie die leeren Tage', luecke);
t.ok(/typisch/.test(I.antwortRichtigstellen('egal', { verschoben: true, leer: [], voll: [0, 1, 2, 3, 4], frei: false })), 'aufgefüllt → sie bittet ums Nachsehen');

const halb = I.antwortRichtigstellen('KW 51 ist eingetragen. Montag, Dienstag, Donnerstag und Freitag sind noch leer – was war da?', { verschoben: false, leer: [0, 1], voll: [2, 3, 4], frei: true });
t.ok(halb.startsWith('KW 51 ist eingetragen.') && halb.includes('**Montag** und **Dienstag** sind noch leer') && !/Donnerstag|Freitag/.test(halb), 'gefüllte Tage nennt sie nicht mehr leer (gemessen)', halb);
const beides = '**Mittwoch** steht drin, Montag und Dienstag sind noch leer.';
t.ok(I.antwortRichtigstellen(beides, { verschoben: false, leer: [0, 1], voll: [2], frei: false }) === beides, 'Gegenprobe: ein richtiger Satz bleibt Wort für Wort');
const teilzeit = 'Steht drin. Freitag bleibt leer, da arbeitest du nicht.';
t.ok(I.antwortRichtigstellen(teilzeit, { verschoben: false, leer: [], voll: [0, 1, 2, 3], frei: false }) === teilzeit, 'freier Tag bei Teilzeit darf leer genannt werden');

const komplett = I.antwortRichtigstellen('**Mittwoch** steht drin: Schule. **Montag**, **Dienstag**, **Donnerstag** und **Freitag** habe ich befüllt. Die Woche ist komplett, du kannst sie übernehmen.', { verschoben: false, leer: [4], voll: [0, 1, 2, 3], frei: true });
t.ok(komplett === '**Mittwoch** steht drin: Schule. **Freitag** ist noch leer. Was war da, oder soll ich ihn füllen?', '„komplett“ über einem leeren Freitag (gemessen)', komplett);
const geloescht = 'Donnerstag ist gelöscht.';
t.ok(I.antwortRichtigstellen(geloescht, { verschoben: false, leer: [3], voll: [0, 1, 2, 4], frei: false }) === geloescht, 'Gegenprobe: ein Löschen darf den leeren Tag nennen');

t.gruppe('Alles auf einem Tag');
const haufen = lauf(ja[3], [[], [], schule('Netzwerktechnik', ['Netzwerktechnik']), [], ['Kabel gepatcht', 'Notebook aufgesetzt', 'Lager aufgeräumt']]);
t.ok(zeilen(haufen)[0][0] === 'Kabel gepatcht' && zeilen(haufen)[1][0] === 'Notebook aufgesetzt' && zeilen(haufen)[3][0] === 'Lager aufgeräumt' && !zeilen(haufen)[4].length, 'drei Tätigkeiten am Freitag → verteilt in seiner Reihenfolge (gemessen)', zeilen(haufen));
t.ok(haufen.verschoben && haufen.leer.join() === '4', 'Freitag gilt danach als leer', haufen.leer);
const paar = lauf(ja[2], [['A', 'B'], ['C', '- D', 'E'], ['F'], [], []]);
t.ok(zeilen(paar).every(x => x.length) && zeilen(paar).flat().join() === 'A,B,C,- D,E,F', 'nichts geht verloren, ein Unterpunkt bleibt bei seinem Oberpunkt', zeilen(paar));
const passt2 = lauf(ja[2], [['A', 'B'], ['C'], ['D'], ['E'], ['F']]);
t.ok(!passt2.verschoben, 'Gegenprobe: hat jeder Tag etwas, bleibt die Verteilung');

{
    const e2 = ladeEngine({ speicher: {} });
    runInContext(CHAT, e2.sandbox, { filename: 'ais-chat.js' });
    e2.AIStudio.init();
    e2.AIStudio.konfigSetzen({ schultage: [3] });
    const I2 = e2.sandbox.AISChat._intern, txt = 'Kabel gepatcht, Notebook aufgesetzt, Lager aufgeräumt';
    const z = I2.entwurfZusammenfuehren(I2.leererEntwurf(), [{ day: 'Freitag', entries: ['A', 'B', 'C', 'D'] }], 'stichpunkte', null);
    const r = I2.wocheAufraeumen(I2.leererEntwurf(), z.entwurf, z.geaendert, txt, txt, I2.freieAufzaehlung(txt));
    t.ok(r.verschoben && !r.entwurf.tage[3].entries.length && r.entwurf.tage[2].entries.length === 1, 'ein fester Schultag bekommt keine Arbeit zugeteilt', r.entwurf.tage.map(x => x.entries));
}

t.gruppe('Nichts angekommen');
const weg = lauf(ja[3], [[], [], schule('Netzwerktechnik', ['Netzwerktechnik']), [], []]);
t.ok(weg.verloren, 'Tätigkeiten genannt, aber kein Arbeitstag gefüllt → bemerkt');
const wegText = I.antwortRichtigstellen('KW 51 ist eingetragen: Kabel gepatcht.', weg);
t.ok(/nur \*\*Mittwoch\*\* drin/.test(wegText) && !/Kabel/.test(wegText), 'die Antwort behauptet nichts Eingetragenes, das fehlt', wegText);
t.ok(!lauf(nein[0], [[], [], schule('Englisch', ['Englisch']), [], []]).verloren, 'Gegenprobe: nur Schule genannt → nichts verloren');
t.ok(I.hatArbeitstag([{ entries: ['a'] }]) && !I.hatArbeitstag([{ entries: ['a'], schule: true }, { entries: [] }]), 'hatArbeitstag: Schule zählt nicht');

t.gruppe('Gesetzliche Feiertage');
{
    const mit = (eintraege) => {
        const e = ladeEngine({ speicher: { tg_pro_data: JSON.stringify({ settings: { hours: [0, 8, 8, 8, 8, 8, 0], bundesland: 'BY' }, entries: eintraege }) } });
        runInContext(readFileSync(new URL('../Assets/js/feiertage.js', import.meta.url), 'utf8') + '\n;\n' + CHAT, e.sandbox, { filename: 'ais-chat.js' });
        e.AIStudio.init();
        const X = e.sandbox.AISChat._intern;
        return { X, frei: X.freieFeiertage('2026-12-28', X.leererEntwurf()) };
    };
    const leer = mit([]);
    t.ok(leer.frei.map(f => f.i + f.name).join() === '4Neujahr' && leer.X.feiertagHinweis(leer.frei).includes('Freitag ist Neujahr'), 'KW 53/2026: Neujahr wird dem Assistenten genannt', leer.frei);
    t.ok(!mit([{ date: '2027-01-01', type: 'work', worked: 4 }]).frei.length, 'Notdienst steht in der Zeiterfassung: kein Feiertag ohne Tätigkeiten');
}

t.gruppe('Verdrahtung in senden()');
t.ok(I.ohneEntwurfArt('Hallo', { days: [{ entries: ['Ticket'] }], antwort: 'Passt?' }) === 'verworfen' && I.ohneEntwurfArt('Hallo', { days: [], antwort: 'Was war los?' }) === 'kurz'
    && I.ohneEntwurfArt('Kannst du mir bitte beim Bericht helfen', { days: [], antwort: 'Was hast du gemacht?' }) === 'rueckfrage' && I.ohneEntwurfArt('Kannst du mir bitte beim Bericht helfen', { antwort: 'Gern.' }) === 'sonst', 'Antwort ohne Tag: Grund richtig eingeordnet');
t.ok(CHAT.includes("bhMess('assistent_ohne_entwurf_' + ohneEntwurfArt(text, ergebnis))") && ['verworfen', 'kurz', 'rueckfrage', 'sonst'].every(x => readFileSync(new URL('../Assets/js/insights/insights.js', import.meta.url), 'utf8').includes("'assistent_ohne_entwurf_" + x + "'")), 'Grund wird gemessen und hat in /insights/ einen Namen');
t.ok(/frei && gespraech\.id === chatId && !hatArbeitstag\(ergebnis\.days\)/.test(CHAT) && (CHAT.match(/NACHFASS_HINWEIS, beiStrom/g) || []).length === 1, 'fasst genau einmal nach');
t.ok(/const frei = datum \|\| \(opt && Array\.isArray\(opt\.nurTage\)\) \? null : freieAufzaehlung\(text\)/.test(CHAT), 'Datum und Tag-Knopf schalten die Aufzählung ab');
t.ok(/zus\.entwurf = auf\.entwurf/.test(CHAT) && /antwortRichtigstellen\(ergebnis\.antwort/.test(CHAT), 'Tage und Antwort laufen durch die Kontrolle');

t.abschluss('ais-chat-woche');
