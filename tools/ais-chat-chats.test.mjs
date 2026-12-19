import { readFileSync } from 'node:fs';
import { runInContext } from 'node:vm';
import { ladeEngine, pruefrahmen } from './berichtsheft-laden.mjs';

const t = pruefrahmen();
const quelle = readFileSync(new URL('../Assets/js/berichtsheft/ais-chat.js', import.meta.url), 'utf8').split('\r\n').join('\n');
const V = 'bh_chats_v2';
const alt = {
    woche: '2027-W01', nachrichten: [
        { rolle: 'nutzer', text: 'Server eingebaut' },
        { rolle: 'assistent', text: 'Fertig', chips: ['a'], wer: 'b', knopf: 'mehrwochen', passLink: true,
            mw: { anzahl: 3 }, woche: { days: [] }, stapel: [{ status: 'fertig', planText: 'abc', tage: [] }], stapelImHeft: false }
    ],
    entwurf: { kw: 53, tage: [{ index: 0, entries: ['Server'] }] }
};
const v1 = { bh_chat_v1: JSON.stringify(alt) };
function start(speicher = {}, vor = () => {}, fetchImpl) {
    const signale = {}, mess = [], fehler = [], events = [];
    const e = ladeEngine({ speicher, fetchImpl, globals: { AbortController, getWeekNumber: () => 1 } });
    const s = e.sandbox;
    s.addEventListener = (name, fn) => { signale[name] = fn; };
    s.document.addEventListener = s.addEventListener;
    s.CustomEvent = class { constructor(type) { this.type = type; } };
    s.document.dispatchEvent = ev => events.push(ev.type);
    s.mwlEvent = (name, props) => mess.push(props);
    s.showToast = (text, art) => { if (art === 'error') fehler.push(text); };
    vor(s);
    runInContext(quelle, s, { filename: 'ais-chat.js' });
    e.AIStudio.init();
    const A = s.AISChat, I = A._intern, l = s.localStorage;
    return { A, I, s, l, signale, mess, fehler, events, roh: () => JSON.parse(l.getItem(V)),
        neu: () => start({ [V]: l.getItem(V) }) };
}
function eintrag(e, text) {
    const g = e.I.gespraech();
    g.nachrichten.push({ rolle: 'nutzer', text });
    g.entwurf.tage[0].entries.push(text);
    e.I.speichern();
    return g.id;
}

t.gruppe('Migration und Startseite vor init');
{
    const e = start(v1, s => { s.document.readyState = 'loading'; });
    t.ok(!e.l.getItem(V), 'vor init kein Archiv');
    const o = e.A.offenerEntwurf();
    t.ok(o.kw === 53 && o.jahr === 2026 && o.montag === '2026-12-28', 'KW 53 gehört ins Vorjahr');
    t.ok(e.I.montagFuer(1, 2026) === '2025-12-29' && e.I.montagFuer(52, 2025) === '2025-12-22', 'ISO-Wochen über Silvester');
    e.signale.DOMContentLoaded();
    const g = e.roh().chats[0];
    t.ok(!e.l.getItem('bh_chat_v1') && g.id === o.chatId && g.nachrichten.every(n => n.id), 'eindeutige Migration');
    t.ok(Object.entries(alt.nachrichten[1]).every(([k, v]) => JSON.stringify(g.nachrichten[1][k]) === JSON.stringify(v)), 'alle Nachrichtenfelder');
    t.ok(e.mess.filter(m => m.aktion === 'assistent_chat_migriert').length === 1, 'einmalige Migration');
    const neu = start({ ...v1, [V]: e.l.getItem(V) });
    t.ok(neu.A.chats().length === 1 && neu.A.aktiverChat() === g.id, 'V2 hat Vorrang');
    const voll = start(v1, s => {
        const set = s.localStorage.setItem;
        s.localStorage.setItem = (k, wert) => { if (k === V) throw new Error('Quota'); set(k, wert); };
    });
    t.ok(voll.l.getItem('bh_chat_v1') === v1.bh_chat_v1 && !voll.l.getItem(V) &&
        voll.mess.some(m => m.aktion === 'assistent_chat_speicherfehler'), 'Schreibfehler lässt Altbestand intakt');
    const kaputt = start(v1, s => {
        const get = s.localStorage.getItem;
        s.localStorage.getItem = k => k === V && get(V) ? 'kaputt' : get(k);
    });
    t.ok(kaputt.l.getItem('bh_chat_v1') === v1.bh_chat_v1 && kaputt.fehler.length > 0, 'Rücklesen fehlgeschlagen, V1 bleibt');
    for (const roh of ['{', '{"version":2,"chats":[{}],"revision":1}']) {
        const defekt = start({ ...v1, [V]: roh });
        t.ok(!defekt.A.neuerChat() && defekt.l.getItem(V) === roh && !!defekt.l.getItem('bh_chat_v1'), 'defektes Archiv bleibt unberührt');
    }
}
t.gruppe('Wechsel, Löschen, Rückgängig');
{
    const e = start();
    t.ok(e.A.neuerChat() && !e.l.getItem(V), 'ohne Inhalt kein erster Eintrag');
    const a = eintrag(e, 'Erster Chat');
    const original = JSON.stringify(e.roh().chats[0]);
    t.ok(e.A.neuerChat() && e.A.chats().length === 1 && !e.A.chats()[0].aktiv, 'leerer Start belegt keinen Platz');
    const b = eintrag(e, 'Zweiter Chat');
    const n = e.neu();
    t.ok(n.A.chats()[0].id === b && n.A.chats()[1].id === a && n.A.chats()[0].montag === n.A.chats()[1].montag, 'gleiche Woche, getrennte Gespräche');
    t.ok(n.A.chatOeffnen(a) && JSON.stringify(n.I.gespraech()) === original, 'alter Chat nach Neuladen unverändert');
    t.ok(n.A.offenerEntwurf().chatId === a && n.A.offenerEntwurf().weitereOffene === 1, 'Startseite bevorzugt aktiv');
    t.ok(!n.A.chatOeffnen('unbekannt') && !n.A.chatLoeschen('unbekannt'), 'unbekannte ID');
    t.ok(n.A.chatLoeschen(b) && n.neu().A.chats().length === 1 && !n.neu().A.chatWiederherstellen(), 'Löschung überlebt Neuladen, Undo nur in Sitzung');
    t.ok(n.A.chatWiederherstellen() && !n.A.chatWiederherstellen() && n.A.chats().length === 2, 'einmaliges Wiederherstellen');
    runInContext('AIStudio.insertAll = () => {}', n.s);
    n.A.entwurfUebernehmen(a);
    const montag = n.I.gespraech().montag;
    n.A.chatOeffnen(b);
    n.A.berichtGespeichert({ id: 8, year: 2, dateFrom: '2000-01-03' });
    t.ok(!n.A.chats().some(g => g.imHeft), 'falscher Montag');
    n.A.berichtGespeichert({ id: 9, year: 2, dateFrom: montag });
    t.ok(n.A.chats().find(g => g.imHeft)?.id === a && n.A.aktiverChat() === b, 'Speichern gehört zur Übergabe');
    n.A.uebernahmeZurueck({ id: 8 });
    t.ok(n.A.chats().some(g => g.imHeft), 'falsche Bericht-ID');
    n.A.uebernahmeZurueck({ id: 9 });
    t.ok(n.A.chats().every(g => g.offen) && n.A.aktiverChat() === b, 'Rückgängig nach Wechsel');
    t.ok(n.events.includes('aischat:chats') && !JSON.stringify(n.mess).includes('Erster Chat'), 'Listenereignis, keine Inhalte in Messpunkten');
}
{
    const e = start();
    e.A.nachtragen(1, 2026);
    const a = e.A.aktiverChat();
    e.A.nachtragen(1, 2027);
    t.ok(a !== e.A.aktiverChat() && e.A.chats().length === 2, 'KW 1 in zwei Jahren');
    e.A.nachtragen(1, 2026);
    t.ok(e.A.aktiverChat() === a && e.A.chats().length === 2, 'vorhandener Montag');
    e.I.wochenwechsel();
    t.ok(!e.I.gespraech().nachrichten.length && e.A.chatOeffnen(a) && e.I.gespraech().nachrichten.length === 1,
        'Wochenwechsel ohne Entwurf lässt Nachrichten im Archiv');
    const g = e.I.gespraech();
    g.nachrichten.unshift({ rolle: 'assistent', stapel: [{ status: 'fertig' }] });
    for (let i = 0; i < 65; i++) g.nachrichten.push({ rolle: 'nutzer', text: String(i) });
    e.I.speichern();
    const n = e.neu().I.gespraech().nachrichten;
    t.ok(n.length === 61 && n[0].stapel && n[1].text === '5', 'offener Stapel zusätzlich zu 60 Nachrichten geschützt');
}
t.gruppe('Speicherdruck und Stapel');
{
    const e = start(v1);
    const vorher = e.l.getItem(V), set = e.l.setItem;
    e.l.setItem = () => { throw new Error('Quota'); };
    e.I.gespraech().nachrichten.push({ rolle: 'nutzer', text: 'Neu' });
    t.ok(!e.I.speichern() && !e.A.neuerChat() && e.l.getItem(V) === vorher && e.fehler.length > 0, 'voller Speicher, Wechsel blockiert');
    e.l.setItem = set;
    t.ok(e.I.speichern() && e.neu().A.chats()[0].anzahl === 3, 'erneuter Versuch');
    const n = e.I.gespraech().nachrichten[1];
    e.s.BHMehrwochen = { insHeft: () => ({ n: 0, doppelt: 0 }) };
    e.A.stapelInsHeft(1);
    t.ok(!n.stapelImHeft, 'nichts übernommen');
    n.stapel.push({ status: 'fehler' });
    e.s.BHMehrwochen.insHeft = () => ({ n: 1, doppelt: 0 });
    e.A.stapelInsHeft(1);
    t.ok(!n.stapelImHeft, 'Teilfehler bleibt offen');
    n.stapel[1] = { status: 'fertig', tage: [] };
    e.s.BHMehrwochen.insHeft = () => ({ n: 1, doppelt: 1 });
    e.A.stapelInsHeft(1);
    t.ok(n.stapelImHeft && e.neu().I.gespraech().nachrichten[1].stapelImHeft, 'alle im Heft einschließlich Dublette');
}
{
    const e = start();
    const offen = eintrag(e, 'offen');
    for (let i = 0; i < 31; i++) {
        e.A.neuerChat();
        e.I.gespraech().erledigt = true;
        eintrag(e, 'fertig ' + i);
    }
    t.ok(e.A.chats().length === 31 && !e.A.chats().some(g => g.titel === 'fertig 0') && e.A.chatOeffnen(offen), '30 erledigte und alter offener Chat');
}
t.gruppe('Zweiter Tab und verspätete Antwort');
{
    let antwort;
    const e = start({}, () => {}, () => new Promise(resolve => { antwort = resolve; }));
    const a = eintrag(e, 'Erster');
    const tab = e.neu();
    tab.A.neuerChat();
    const b = eintrag(tab, 'Zweiter');
    function abgleich() {
        e.l.setItem(V, tab.l.getItem(V));
        e.signale.storage({ key: V, newValue: tab.l.getItem(V) });
    }
    abgleich();
    t.ok(e.A.chats().length === 2 && e.A.aktiverChat() === a, 'anderer Tab wechselt nicht die lokale Auswahl');
    const warten = e.A.senden(null, 'Montag Server eingebaut');
    t.ok(!!antwort && !e.A.chatOeffnen(b) && !e.A.neuerChat() && !e.A.chatLoeschen(a), 'während der Antwort gesperrt');
    tab.l.setItem(V, e.l.getItem(V));
    tab.signale.storage({ key: V });
    eintrag(tab, 'Noch etwas');
    abgleich();
    antwort({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"antwort":"Späte Antwort","days":[]}' }] } }] }) });
    await warten;
    t.ok(e.A.aktiverChat() === a && e.I.gespraech().nachrichten.at(-1).text === 'Späte Antwort', 'Antwort im ersten Chat');
    t.ok(e.A.chatOeffnen(b) && e.I.gespraech().nachrichten.at(-1).text === 'Noch etwas', 'Änderung im zweiten Chat erhalten');
}
{
    const e = start();
    const id = eintrag(e, 'Gemeinsam');
    const tab = e.neu();
    eintrag(tab, 'Fassung zwei');
    e.l.setItem(V, tab.l.getItem(V));
    eintrag(e, 'Fassung eins');
    const n = e.neu();
    t.ok(n.A.chats().length === 2 && n.A.aktiverChat() === id, 'gleichzeitige Änderungen im selben Chat behalten beide Fassungen');
    t.ok(n.I.gespraech().nachrichten.at(-1).text === 'Fassung eins' &&
        n.A.chatOeffnen(n.A.chats().find(g => g.id !== id).id) &&
        n.I.gespraech().nachrichten.at(-1).text === 'Fassung zwei', 'kein Vermischen der Antworten');
}
t.abschluss('ais-chat-chats');
