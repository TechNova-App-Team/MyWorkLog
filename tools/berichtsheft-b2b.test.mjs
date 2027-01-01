// Die reine Logik von Assets/js/berichtsheft/bh-b2b.js — die Teile, die ohne
// Supabase pruefbar sind: die Abbildung Bericht -> Zeile, Freigabe -> approval,
// die Code-Erzeugung, die Fehlertexte.
//
// Der Rest (RPCs, RLS, upsert) haengt am Server und ist dort per SQL gegen die
// zwei Rollen geprueft worden (Migration b2b_berichtsheft_datenmodell).
//
// Zwei Fallen aus CLAUDE.md, gegen die hier bewusst gearbeitet wird:
//  - Jede Negativ-Behauptung braucht eine Gegenprobe, dass ueberhaupt etwas
//    geprueft wurde (sonst ist ein leerer Lauf gruen).
//  - `zeileZuApproval` muss GENAU die Felder liefern, die bh-freigabe.js aus
//    `report.approval` liest — sonst bleibt eine serverseitige Freigabe im
//    Badge und im PDF unsichtbar.

import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { webcrypto } from 'node:crypto';

let bestanden = 0, fehlgeschlagen = 0;
const gruppe = (t) => console.log('\n▶ ' + t);
const ok = (bed, name, detail) => {
    if (bed) { bestanden++; console.log('  ok    ' + name); }
    else { fehlgeschlagen++; console.log('  FEHL  ' + name + (detail ? '\n        ' + detail : '')); }
};

// ── bh-b2b.js in einen vm-Kontext laden ────────────────────────────────────
const SRC = readFileSync(
    new URL('../Assets/js/berichtsheft/bh-b2b.js', import.meta.url), 'utf8'
).split('\r\n').join('\n');

const lsStore = new Map();
const sandbox = {
    console,
    SUPABASE_CONFIG: { URL: 'https://example.supabase.co', ANON_KEY: 'x' },
    crypto: {
        getRandomValues: (a) => { for (let i = 0; i < a.length; i++) a[i] = (i * 37 + 11) % 256; return a; },
        subtle: webcrypto.subtle,
    },
    TextEncoder,
    localStorage: {
        getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
        setItem: (k, v) => lsStore.set(k, String(v)),
        removeItem: (k) => lsStore.delete(k),
    },
    // Attrappe fuer mwl-sign.js: signString echt (Round-Trip), verifyString
    // vergleicht nur den Text — reicht fuer die freigabePruefen-Logik.
    MWLSign: {
        available: () => true,
        signString: async (str) => ({ k: 'PUB-A', g: 'sig:' + str }),
        verifyString: async (str, sig) => !!sig && sig.g === 'sig:' + str,
    },
    document: { createElement: () => ({}), head: { appendChild: () => {} } },
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
createContext(sandbox);
runInContext(SRC, sandbox, { filename: 'bh-b2b.js' });

const B = sandbox.BHB2B;
const I = B && B._intern;

ok(!!B, 'window.BHB2B ist da');
ok(!!I, 'BHB2B._intern ist da');
if (!I) { console.log('\nAbbruch: kein _intern'); process.exit(1); }

// ── berichtZuZeile: Spaltennamen ──────────────────────────────────────────
gruppe('berichtZuZeile — Zeilenform');

const bsp = {
    id: 12345, year: 2, week: 10, dateFrom: '2026-03-02', dateTo: '2026-03-06',
    department: 'Netzwerk', activities: 'Woche 10', mode: 'weekly',
    instruction: 'AD gehaertet', school: 'IT-Systeme', hours: 38.5,
    status: 'complete', source: 'cloud', updatedAt: '2026-03-06T18:00:00.000Z'
};
const zeile = I.berichtZuZeile(bsp, 'B-1', 'AZ-1');

// created_at / updated_at kommen aus dem Server-Trigger, NICHT aus der Zeile.
const SOLL_KEYS = ['betrieb_id', 'azubi_id', 'client_id', 'jahr', 'kw', 'datum_von',
    'datum_bis', 'inhalt', 'status', 'quelle', 'ki_erzeugt', 'geloescht_at'].sort();
ok(Object.keys(zeile).sort().join() === SOLL_KEYS.join(),
    'Zeile hat genau die erwarteten Spalten (ohne created_at/updated_at — Trigger)',
    'ist: ' + Object.keys(zeile).sort().join());

ok(zeile.client_id === '12345' && typeof zeile.client_id === 'string',
    'client_id ist die report.id als String');
ok(zeile.betrieb_id === 'B-1' && zeile.azubi_id === 'AZ-1', 'betrieb_id / azubi_id durchgereicht');
ok(zeile.jahr === 2 && zeile.kw === 10, 'jahr / kw uebernommen');
ok(zeile.status === 'complete', 'status uebernommen');
ok(zeile.quelle === 'cloud', 'quelle uebernommen');
ok(zeile.ki_erzeugt === true, 'ki_erzeugt aus source=cloud abgeleitet');
ok(zeile.inhalt && zeile.inhalt.instruction === 'AD gehaertet' && zeile.inhalt.school === 'IT-Systeme',
    'inhalt traegt Anleitung und Berufsschule');
ok(!('activities' in zeile) && !('approval' in zeile),
    'roher activities-/approval-Rest bleibt aus der Zeile');

gruppe('berichtZuZeile — Grenzen und Vokabular');

ok(I.berichtZuZeile({ id: 'a', year: 9, week: 99 }, 'b', 'z').jahr === 5,
    'jahr > 5 wird auf 5 geklemmt (Tabellen-Check jahr between 1 and 5)');
ok(I.berichtZuZeile({ id: 'a', year: 0, week: 0 }, 'b', 'z').kw === 1,
    'kw < 1 wird auf 1 geklemmt');
ok(I.berichtZuZeile({ id: 'a', year: 1, week: 60 }, 'b', 'z').kw === 53,
    'kw > 53 wird auf 53 geklemmt');
ok(I.berichtZuZeile({ id: 'a', status: 'draft' }, 'b', 'z').status === 'incomplete',
    "unbekannter Status faellt auf 'incomplete' (nicht 'draft' — das kennt die Seite nicht)");
ok(I.berichtZuZeile({ id: 'a', status: 'quatsch' }, 'b', 'z').status === 'incomplete',
    'Mist-Status faellt auf incomplete');
['incomplete', 'complete', 'signed'].forEach(s =>
    ok(I.berichtZuZeile({ id: 'a', status: s }, 'b', 'z').status === s, `Status '${s}' bleibt`));
ok(I.berichtZuZeile({ id: 'a', source: 'geraten' }, 'b', 'z').quelle === 'local',
    "unbekannte quelle faellt auf 'local'");
ok(I.berichtZuZeile({ id: 'a' }, 'b', 'z').datum_von === null,
    'fehlendes dateFrom wird null (nicht leerer String — date-Spalte)');

gruppe('berichtZuZeile — Tagesmodus');
const tag = I.berichtZuZeile({
    id: 't', mode: 'daily',
    dailyActivities: { monday: 'x' }, dailyHours: { monday: 8 }, dailySchool: { wednesday: 'Mathe' }
}, 'b', 'z');
ok(tag.inhalt.mode === 'daily' && tag.inhalt.dailyActivities && tag.inhalt.dailyHours && tag.inhalt.dailySchool,
    'Tagesfelder landen komplett in inhalt');

// ── zeileZuApproval: exakt die Felder, die bh-freigabe.js liest ───────────
gruppe('zeileZuApproval — Form, die der Rest der Seite kennt');

const f = {
    entscheidung: 'approved', ausbilder_name: 'Frau Schneider',
    anmerkung: 'Passt.', pruefsumme: 'abc', erstellt_at: '2026-03-07T09:00:00.000Z',
    signatur: { g: 'SIG', k: 'PUB' }
};
const a = I.zeileZuApproval(f);

// bh-freigabe.js: bhIsLocked liest a.state; bhApprovalBadge liest a.state + a.by;
// renderReports/renderStapel (Rotstift) lesen a.state + a.by + a.note; der PDF-Pfad reicht approval
// durch buildIhkFormModel -> drawSignatures.
ok(a.state === 'approved', 'state (bhIsLocked / Badge)');
ok(a.by === 'Frau Schneider', 'by  (Badge / Note)');
ok(a.note === 'Passt.', 'note (Note / Rueckgabegrund)');
ok(a.at === '2026-03-07T09:00:00.000Z', 'at');
ok(a.trust === 'server' && a.server === true,
    "trust='server' grenzt die Server-Freigabe vom Link-Weg ab ('first'/'known'/'other-device')");
ok(a.sig === 'SIG' && a.pub === 'PUB', 'ECDSA-Signatur durchgereicht, wenn vorhanden');
ok(a.pruefsumme === 'abc', 'pruefsumme fuer die Ketten-Pruefung (Schritt 2)');

const r = I.zeileZuApproval({ entscheidung: 'rejected', anmerkung: '' });
ok(r.state === 'rejected' && r.by === '' && r.sig === '',
    'Rueckgabe ohne Name/Signatur ergibt leere Strings, nicht undefined');
ok(I.zeileZuApproval(null) === null, 'null rein -> null raus (kein Wurf)');

// bhIsLocked-Nachbau: nur 'approved' sperrt.
const bhIsLocked = (rep) => !!(rep && rep.approval && rep.approval.state === 'approved');
ok(bhIsLocked({ approval: I.zeileZuApproval(f) }) === true, 'approved sperrt den Bericht');
ok(bhIsLocked({ approval: I.zeileZuApproval({ entscheidung: 'rejected' }) }) === false,
    'rejected sperrt nicht');

// ── geltendeEntscheidung: nach einem Betriebswechsel ─────────────────────
gruppe('geltendeEntscheidung — was nach einem Betriebswechsel gilt');
{
    const e = (betrieb_id, entscheidung) => ({ betrieb_id, entscheidung });
    const g = I.geltendeEntscheidung;
    ok(g([], 'B') === null, 'keine Entscheidung → offen');
    ok(g([e('A', 'rejected'), e('A', 'approved')], 'B')?.entscheidung === 'approved', 'abgezeichnet bleibt abgezeichnet');
    ok(g([e('A', 'rejected')], 'B') === null, 'Rueckgabe des frueheren Betriebs gilt nicht mehr');
    ok(g([e('A', 'approved'), e('A', 'rejected')], 'B') === null, 'eine dort widerrufene Freigabe auch nicht');
    ok(g([e('A', 'approved'), e('B', 'rejected')], 'B')?.entscheidung === 'rejected', 'der neue Betrieb entscheidet zuletzt');
    ok(g([e('A', 'approved'), e('B', 'rejected')], 'C') === null, 'dritter Betrieb: die ueberholte Freigabe lebt nicht wieder auf');
    ok(g([e('A', 'approved'), e('B', 'rejected')], 'A') === null, 'auch nicht bei der Rueckkehr zum ersten Betrieb');
    ok(g([e(null, 'approved')], 'B')?.entscheidung === 'approved', 'auch wenn der fruehere Betrieb geloescht ist');
}

// ── freundlich ───────────────────────────────────────────────────────────
gruppe('freundlich — Fehlertexte');
ok(/abgelaufen/i.test(I.freundlich('Einladungscode ist abgelaufen')), 'abgelaufen');
ok(/schon verwendet/i.test(I.freundlich('Einladungscode wurde bereits benutzt')), 'bereits benutzt');
ok(/gibt es nicht/i.test(I.freundlich('Einladungscode unbekannt')), 'unbekannt');
ok(I.freundlich('irgendein Rohtext') === 'irgendein Rohtext', 'unbekannter Text bleibt unveraendert');

// ── ganzzahl ─────────────────────────────────────────────────────────────
gruppe('ganzzahl');
ok(I.ganzzahl('3', 1, 5, 1) === 3, 'String-Zahl');
ok(I.ganzzahl(undefined, 1, 5, 2) === 2, 'undefined -> Fallback');
ok(I.ganzzahl('abc', 1, 5, 1) === 1, 'Unsinn -> Fallback');
ok(I.ganzzahl(10, 1, 5, 1) === 5, 'ueber max -> max');

// ── kanonisch / pruefsumme ──────────────────────────────────────────────
gruppe('kanonisch — stabile Serialisierung');
ok(I.kanonisch({ b: 1, a: 2 }) === I.kanonisch({ a: 2, b: 1 }),
    'Schluesselreihenfolge egal');
ok(I.kanonisch({ x: { d: 1, c: 2 } }) === '{"x":{"c":2,"d":1}}',
    'auch verschachtelte Objekte werden sortiert');
ok(I.kanonisch(undefined) === 'null' && I.kanonisch(null) === 'null',
    'undefined und null werden beide zu null');
ok(I.kanonisch([3, 1, 2]) === '[3,1,2]', 'Array-Reihenfolge bleibt (kein Sortieren)');

gruppe('pruefsumme — reproduzierbar und inhaltsabhaengig');
const ber1 = { jahr: 2, kw: 10, datum_von: '2026-03-02', datum_bis: '2026-03-06', inhalt: { activities: 'x', hours: 38 } };
const ber1b = { kw: 10, jahr: 2, datum_bis: '2026-03-06', datum_von: '2026-03-02', inhalt: { hours: 38, activities: 'x' } };
const s1 = await B.pruefsumme(ber1);
const s1b = await B.pruefsumme(ber1b);
const s2 = await B.pruefsumme(Object.assign({}, ber1, { inhalt: { activities: 'y', hours: 38 } }));
ok(/^[0-9a-f]{64}$/.test(s1), 'SHA-256 als 64 Hexzeichen');
ok(s1 === s1b, 'gleiche Daten, andere Feldreihenfolge → gleiche Summe');
ok(s1 !== s2, 'geaenderter Inhalt → andere Summe (Schritt-2-Fundament)');
ok(await B.pruefsumme({ jahr: 1, kw: 1 }) === await B.pruefsumme({ jahr: 1, kw: 1, inhalt: {} }),
    'fehlendes inhalt zaehlt wie leeres Objekt');

// ── berichtKern deckt sich mit berichtZuZeile ──────────────────────────
// Der Azubi hasht ueber berichtKern(report), der Ausbilder ueber die
// Server-Zeile. Beide muessen exakt dieselbe Summe ergeben, sonst meldet
// jede abgezeichnete Woche „geaendert".
gruppe('berichtKern <-> berichtZuZeile — identische Grundlage');
const rep = {
    id: 7, year: 2, week: 10, dateFrom: '2026-03-02', dateTo: '2026-03-06',
    activities: 'Woche 10', mode: 'weekly', instruction: 'AD', school: 'IT', department: 'Netz',
    hours: 38, status: 'complete', source: 'local'
};
const kern = I.berichtKern(rep);
const zk = I.berichtZuZeile(rep, 'B', 'AZ');
ok(JSON.stringify(kern.inhalt) === JSON.stringify(zk.inhalt), 'inhalt identisch');
ok(kern.jahr === zk.jahr && kern.kw === zk.kw
    && kern.datum_von === zk.datum_von && kern.datum_bis === zk.datum_bis,
    'jahr / kw / datum identisch');
// Die Summe aus dem lokalen Bericht == Summe aus der (gespiegelten) Server-Zeile
const summeLokal = await B.pruefsumme(kern);
const summeServer = await B.pruefsumme({
    jahr: zk.jahr, kw: zk.kw, datum_von: zk.datum_von, datum_bis: zk.datum_bis, inhalt: zk.inhalt
});
ok(summeLokal === summeServer, 'Azubi- und Ausbilder-Pruefsumme stimmen ueberein');

// ── berichtVeraendert ─────────────────────────────────────────────────
gruppe('berichtVeraendert');
const approvedReport = Object.assign({}, rep, { approval: { state: 'approved', pruefsumme: summeLokal } });
ok(await B.berichtVeraendert(approvedReport) === false, 'unveraenderte Woche → false');
const editedReport = Object.assign({}, rep, { activities: 'jetzt anders', approval: { state: 'approved', pruefsumme: summeLokal } });
ok(await B.berichtVeraendert(editedReport) === true, 'nach Textaenderung → true');
ok(await B.berichtVeraendert(Object.assign({}, rep, { approval: { state: 'approved' } })) === false,
    'ohne gespeicherte Pruefsumme (alte Freigabe) → false, keine falsche Warnung');
ok(await B.berichtVeraendert(Object.assign({}, rep, { approval: { state: 'rejected', pruefsumme: 'x' } })) === false,
    'rejected → false (nur approved wird geprueft)');
ok(await B.berichtVeraendert(rep) === false, 'ohne approval → false');

// ── ketteVerifizieren ─────────────────────────────────────────────────
gruppe('ketteVerifizieren — prev_pruefsumme-Kette');
ok(I.ketteVerifizieren([]).ok === true, 'leere Liste → ok');
ok(I.ketteVerifizieren([{ pruefsumme: 'A', prev_pruefsumme: null }]).ok === true,
    'erste Freigabe mit prev = null → ok');
ok(I.ketteVerifizieren([{ pruefsumme: 'A', prev_pruefsumme: 'irgendwas' }]).ok === false,
    'erste Freigabe mit prev != null → Bruch');
ok(I.ketteVerifizieren([
    { pruefsumme: 'A', prev_pruefsumme: null },
    { pruefsumme: 'B', prev_pruefsumme: 'A' },
    { pruefsumme: 'C', prev_pruefsumme: 'B' }
]).ok === true, 'intakte Kette über drei Freigaben → ok');
const bruch = I.ketteVerifizieren([
    { pruefsumme: 'A', prev_pruefsumme: null },
    { pruefsumme: 'B', prev_pruefsumme: 'A' },
    { pruefsumme: 'C', prev_pruefsumme: 'X' }   // sollte 'B' sein
]);
ok(bruch.ok === false && bruch.befund === 'kette-unterbrochen' && bruch.bei === 2,
    'Bruch an Position 2 wird erkannt');

ok(I.ketteVerifizieren([
    { betrieb_id: 'A', pruefsumme: 'A', prev_pruefsumme: null },
    { betrieb_id: 'B', pruefsumme: 'B', prev_pruefsumme: null },
    { betrieb_id: 'A', pruefsumme: 'C', prev_pruefsumme: 'A' }
]).ok === true, 'jeder Betrieb fuehrt seine eigene Kette');
ok(I.ketteVerifizieren([
    { betrieb_id: 'A', pruefsumme: 'A', prev_pruefsumme: null },
    { betrieb_id: 'B', pruefsumme: 'B', prev_pruefsumme: null },
    { betrieb_id: 'B', pruefsumme: 'C', prev_pruefsumme: 'A' }
]).ok === false, 'ein Bruch innerhalb eines Betriebs faellt weiter auf');

// ── freigabeSignaturText ──────────────────────────────────────────────
gruppe('freigabeSignaturText — beide Seiten bauen ihn gleich');
const t1 = I.freigabeSignaturText('c-7', 'approved', 'abc');
ok(t1 === I.freigabeSignaturText('c-7', 'approved', 'abc'), 'deterministisch');
ok(t1 !== I.freigabeSignaturText('c-7', 'rejected', 'abc'), 'Entscheidung geht ein');
ok(t1 !== I.freigabeSignaturText('c-7', 'approved', 'xyz'), 'Pruefsumme geht ein');
ok(t1 !== I.freigabeSignaturText('c-8', 'approved', 'abc'), 'client_id geht ein');
ok(t1.indexOf(String.fromCharCode(31)) !== -1, 'Trenner ist der Unit Separator (U+001F)');
ok(t1.startsWith('mwl-freigabe-konto/1'), 'Versionskopf steht vorn');

// ── freigabePruefen — Signatur + Trust-on-first-use ───────────────────
gruppe('freigabePruefen');
lsStore.clear();
const rep2 = { id: 'c-9', approval: { state: 'approved', server: true, pruefsumme: 'ps1', clientId: 'c-9' } };
// gueltige Signatur erzeugen wie die Ausbilder-Seite es taete
rep2.approval.sig = 'sig:' + I.freigabeSignaturText('c-9', 'approved', 'ps1');
rep2.approval.pub = 'PUB-A';
const p1 = await B.freigabePruefen(rep2);
ok(p1.sig === 'gueltig', 'korrekte Signatur → gueltig');
ok(p1.trust === 'first', 'erster Kontakt → first, Schluessel wird gemerkt');
const p2 = await B.freigabePruefen(rep2);
ok(p2.trust === 'known', 'zweiter Kontakt, gleicher Schluessel → known');
const rep3 = Object.assign({}, rep2, { approval: Object.assign({}, rep2.approval, { pub: 'PUB-B' }) });
const p3 = await B.freigabePruefen(rep3);
ok(p3.trust === 'other-device', 'anderer Schluessel → other-device');
const rep4 = { id: 'c-9', approval: { state: 'approved', server: true, pruefsumme: 'ps1', clientId: 'c-9', sig: 'sig:FALSCH', pub: 'PUB-A' } };
ok((await B.freigabePruefen(rep4)).sig === 'ungueltig', 'manipulierte Signatur → ungueltig');
ok(await B.freigabePruefen({ approval: { state: 'approved' } }) === null
    || (await B.freigabePruefen({ approval: { state: 'approved' } })).sig === 'keine',
    'ohne server-Flag → null, sonst keine Signatur');

// ── berichtZuZeile — geloescht_at auf null setzen ──────────────────────
gruppe('berichtZuZeile — geloescht_at handling');
const z1 = I.berichtZuZeile({ id: 'r1', jahr: 1, kw: 1 }, 'b1', 'az1');
ok(z1.geloescht_at === null, 'geloescht_at wird explizit null gesetzt (hebt Soft-Delete auf)');
ok('geloescht_at' in z1, 'geloescht_at ist vorhanden (nicht undefined)');

// ── inhaltDiff: der Aenderungsvergleich ───────────────────────────────
gruppe('inhaltDiff — Feldvergleich');

const vorher = {
    activities: 'Server gepatcht', mode: 'weekly', instruction: 'AD',
    school: '', department: 'IT', hours: 38, form: 'saetze', umfang: 'mittel',
    dailyActivities: null, dailyHours: null, dailySchool: null
};

ok(I.inhaltDiff(vorher, vorher).length === 0, 'gleicher Inhalt → kein Befund');
ok(I.inhaltDiff(null, null).length === 0, 'zweimal nichts → kein Befund');

const d1 = I.inhaltDiff(vorher, Object.assign({}, vorher, { activities: 'Server gepatcht und dokumentiert' }));
ok(d1.length === 1 && d1[0].feld === 'activities' && d1[0].art === 'geaendert',
    'geaenderter Text → genau ein Befund, Art "geaendert"');
ok(d1[0].vorher === 'Server gepatcht' && d1[0].nachher === 'Server gepatcht und dokumentiert',
    'Vorher- und Nachher-Wert stehen im Befund');

const d2 = I.inhaltDiff(vorher, Object.assign({}, vorher, { school: 'IT-Systeme' }));
ok(d2.length === 1 && d2[0].art === 'neu', 'leer → gefuellt ist "neu", nicht "geaendert"');
const d3 = I.inhaltDiff(vorher, Object.assign({}, vorher, { department: '' }));
ok(d3.length === 1 && d3[0].art === 'entfernt', 'gefuellt → leer ist "entfernt"');

ok(I.inhaltDiff(vorher, Object.assign({}, vorher, { hours: 38 })).length === 0,
    'gleiche Zahl → kein Befund');
ok(I.inhaltDiff(vorher, Object.assign({}, vorher, { hours: 40 })).length === 1,
    'andere Zahl → Befund');

// null / undefined / '' / {} sind derselbe Zustand "nichts". Ohne diese
// Gleichsetzung meldet JEDER Bericht im Wochenmodus drei Tagesfelder als
// geaendert, sobald eine Seite sie als {} statt null liefert.
ok(I.inhaltDiff({ school: null }, { school: '' }).length === 0, 'null und "" sind dasselbe Nichts');
ok(I.inhaltDiff({ dailyHours: null }, { dailyHours: {} }).length === 0, 'null und {} sind dasselbe Nichts');

gruppe('inhaltDiff — Tagesfelder');

const tagA = { mode: 'daily', activities: 'Mo … Di …',
    dailyActivities: { monday: 'Kabel gezogen', tuesday: 'Doku' }, dailyHours: { monday: 8 } };
const tagB = { mode: 'daily', activities: 'Mo … Di … NEU',
    dailyActivities: { monday: 'Kabel gezogen', tuesday: 'Doku erweitert' }, dailyHours: { monday: 8 } };
const dt = I.inhaltDiff(tagA, tagB);
ok(dt.length === 1 && dt[0].feld === 'dailyActivities' && dt[0].tag === 'tuesday',
    'geaenderter Tag wird auf den Tag genau benannt');
ok(!dt.some(e => e.feld === 'activities'),
    'im Tagesmodus wird der abgeleitete Wochentext NICHT doppelt gemeldet');

const dt2 = I.inhaltDiff(tagA, Object.assign({}, tagA, { dailySchool: { friday: true } }));
ok(dt2.length === 1 && dt2[0].feld === 'dailySchool' && dt2[0].tag === 'friday' && dt2[0].nachher === true,
    'Berufsschul-Schalter je Tag wird erfasst');

gruppe('inhaltDiff — die Invariante');

// 🔴 Die Karte zeigt „geaendert" anhand der PRUEFSUMME und den Vergleich
// darunter. Waere der Vergleich leer, waehrend die Summe abweicht, stuende
// dort eine Warnung ueber einer leeren Liste — das sieht aus wie ein Fehler
// in der Anzeige. Faengt jedes Feld ab, das spaeter zu berichtInhalt() dazu-
// kommt, ohne dass jemand an DIFF_FELDER gedacht hat.
const felder = Object.keys(I.berichtInhalt({}));
let invarianteOk = 0;
for (const f of felder) {
    const a = I.berichtInhalt({});
    const b = I.berichtInhalt({});
    b[f] = (typeof a[f] === 'number') ? 99 : { geaendert: true };
    const summeAnders = I.kanonisch(a) !== I.kanonisch(b);
    if (summeAnders && I.inhaltDiff(a, b).length > 0) invarianteOk++;
}
ok(invarianteOk === felder.length,
    `jedes Feld aus berichtInhalt() erzeugt einen Befund (${invarianteOk}/${felder.length})`);
ok(felder.length >= 10, `es gibt ueberhaupt Felder zu pruefen (${felder.length})`);

// Gegenprobe zur Invariante: ein Feld, das DIFF_FELDER nicht kennt, faellt
// in den 'sonstiges'-Auffangzweig statt lautlos zu verschwinden.
const dx = I.inhaltDiff({ ganzNeuesFeld: 'a' }, { ganzNeuesFeld: 'b' });
ok(dx.length === 1 && dx[0].feld === 'sonstiges',
    'unbekanntes Feld faellt in den Auffangzweig, statt zu verschwinden');

gruppe('meldungenEindampfen — geloeschte Wochen');

// Die Ereignisse kommen AELTESTE ZUERST vom Server; je (Azubi, Lehrjahr, KW)
// zaehlt der letzte Stand.
const NAMEN = { 'u-a': 'Aylin Azubi', 'u-b': 'Bela Beispiel' };
const ev = (id, azubi, kw, art, opt) => Object.assign({
    id, azubi_id: azubi, client_id: 'c-' + kw, jahr: 1, kw,
    datum_von: '2026-03-02', datum_bis: '2026-03-06', art,
    war_freigegeben: false, erstellt_at: '2026-03-1' + id + 'T10:00:00Z'
}, opt || {});

const wiederhergestellt = I.meldungenEindampfen(
    [ev('1', 'u-a', 10, 'geloescht'), ev('2', 'u-a', 10, 'wiederhergestellt')], [], NAMEN);
ok(wiederhergestellt.length === 0,
    'geloescht + wiederhergestellt ist KEINE Meldung — die Woche ist wieder da');

const zweimal = I.meldungenEindampfen(
    [ev('1', 'u-a', 10, 'geloescht'), ev('2', 'u-a', 10, 'endgueltig_geloescht')], [], NAMEN);
ok(zweimal.length === 1 && zweimal[0].endgueltig === true,
    'weich + endgueltig geloescht ergibt EINE Meldung, und zwar die schaerfere');

const quittiert = I.meldungenEindampfen([ev('1', 'u-a', 10, 'geloescht')], ['1'], NAMEN);
ok(quittiert.length === 0, 'eine quittierte Meldung ist weg');

const zwei = I.meldungenEindampfen(
    [ev('1', 'u-a', 10, 'geloescht'), ev('2', 'u-b', 10, 'geloescht')], [], NAMEN);
ok(zwei.length === 2, 'dieselbe KW bei zwei Azubis sind zwei Meldungen');
ok(zwei[0].wann >= zwei[1].wann, 'juengste Meldung steht oben');
ok(zwei.every(m => m.azubiName), 'jede Meldung traegt den Namen des Azubis');

const alarm = I.meldungenEindampfen(
    [ev('1', 'u-a', 10, 'geloescht', { war_freigegeben: true })], [], NAMEN);
ok(alarm.length === 1 && alarm[0].warFreigegeben === true,
    'eine abgezeichnete Woche wird als solche gemeldet');
ok(alarm[0].kw === 10 && alarm[0].datumVon === '2026-03-02',
    'KW und Zeitraum ueberleben die Loeschung des Berichts');

// Gegenprobe zu den drei Negativ-Behauptungen oben: der Normalfall MUSS
// durchkommen, sonst waeren sie auch bei kaputtem Code gruen (CLAUDE.md).
ok(I.meldungenEindampfen([ev('1', 'u-a', 10, 'geloescht')], [], NAMEN).length === 1,
    'Gegenprobe: eine schlichte Loeschung kommt durch');

// ── Fehlende Wochen fuer die Erinnerung ──────────────────────────────────
gruppe('fehlendeWochen (Erinnerung)');
const HEUTE = new Date(2026, 10, 14, 10, 0);   // Sa 14.11.2026 → letzte fertige Woche ab Mo 02.11.
const fw = I.fehlendeWochen(['2026-10-05', '2026-10-19', '2026-10-21'], HEUTE);
ok(JSON.stringify(fw.wochen) === JSON.stringify(['2026-10-12', '2026-10-26', '2026-11-02']),
    'Luecke in der Mitte und alles nach der letzten Woche bis zur letzten fertigen Woche', JSON.stringify(fw));
ok(fw.gesamt === 3, 'gesamt zaehlt dieselben drei');
ok(!fw.wochen.includes('2026-11-09'), 'die laufende Woche ist nicht verspaetet');
ok(I.fehlendeWochen(['2026-11-12'], HEUTE).gesamt === 0, 'nur die laufende Woche angelegt: nichts fehlt');
ok(I.fehlendeWochen([], HEUTE).gesamt === 0, 'ohne jede Woche gibt es keine Spanne (kein erfundener Beginn)');
ok(I.fehlendeWochen(['2026-10-07'], HEUTE).wochen[0] === '2026-10-12',
    'ein Mittwoch zaehlt fuer seine Woche (Montag 05.10.), die naechste fehlt');
const lang = [];
for (let d = new Date(2024, 0, 1); d < new Date(2024, 0, 2); d.setDate(d.getDate() + 1)) lang.push('2024-01-01');
const viel = I.fehlendeWochen(lang, HEUTE);
ok(viel.gesamt > 80 && viel.wochen.length === 80 && viel.wochen[79] === '2026-11-02',
    'mehr als 80 Luecken: die juengsten 80 bleiben, gesamt zaehlt alle', viel.gesamt + ' / ' + viel.wochen.length);
// Zeitumstellung (25.10.2026): Montage bleiben Montage
ok(I.fehlendeWochen(['2026-10-19'], HEUTE).wochen.every(w => new Date(w + 'T12:00:00').getDay() === 1),
    'ueber die Zeitumstellung hinweg nur Montage');

// ── Audit 17.11.2026: tief verschachtelter Inhalt darf eine Faelschung nicht verdecken ──
gruppe('Pruefsumme schlaegt fehl → gilt als veraendert');
{
    const tief = (n) => { let a = []; for (let i = 0; i < n; i++) a = [a]; return a; };
    const basis = { jahr: 2026, kw: 46, datum_von: '2026-11-09', datum_bis: '2026-11-13', inhalt: { text: 'Original' } };
    // berichtVeraendert() nimmt den App-Bericht (year/week/…), die Summe bildet berichtKern() daraus
    const app = { id: 'r1', year: 2026, week: 46, dateFrom: '2026-11-09', dateTo: '2026-11-13', activities: 'Original' };
    const summe = await B.pruefsumme(I.berichtKern(app));
    const mitFreigabe = (patch) => ({ ...app, ...patch,
        approval: { state: 'approved', pruefsumme: summe } });
    let warf = false;
    try { await B.pruefsumme({ ...basis, inhalt: { text: 'x', _x: tief(200000) } }); } catch (e) { warf = true; }
    ok(warf, 'Gegenprobe: 200.000 Ebenen sprengen kanonisch() wirklich');
    ok(await B.berichtVeraendert(mitFreigabe({})) === false, 'unveraenderte Woche: false');
    ok(await B.berichtVeraendert(mitFreigabe({ activities: 'GEFAELSCHT' })) === true, 'geaenderter Text: true');
    // berichtInhalt() uebernimmt nur feste Felder — die Nutzlast muss in eines davon (form)
    ok(await B.berichtVeraendert(mitFreigabe({ activities: 'GEFAELSCHT', form: { _x: tief(200000) } })) === true,
        'geaenderter Text + Verschachtelungs-Trick: true (vorher false)');
    const cockpit = SRC.slice(SRC.indexOf('for (const az of azubis)'));
    ok(/catch \(e\) \{ abweichend = true; \}/.test(cockpit) && !/catch \(e\) \{ continue; \}/.test(cockpit.slice(0, 800)),
        'Cockpit-Vergleich: catch setzt abweichend = true');
}

// ── Gegenprobe: es wurde ueberhaupt etwas geprueft ───────────────────────
gruppe('Gegenprobe');
ok(bestanden >= 80, `es sind genug Pruefungen gelaufen (${bestanden})`);

console.log(`\nbh-b2b: ${bestanden} ok, ${fehlgeschlagen} fehlgeschlagen`);
process.exit(fehlgeschlagen ? 1 : 0);
