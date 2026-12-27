#!/usr/bin/env node
// ═══ SCHATTEN-BERICHTSHEFT: GROSSE TRESORE UND CLOUD-ABGLEICH ═══
//
// Anlass 27.12.2026: ein Tresor (121 KB hier, 164 KB in der Cloud) ging mit
// „Maximum call stack size exceeded" nicht mehr auf. Geprueft wird deshalb:
//   1. Verschluesseln und Entschluesseln weit ueber der alten Grenze.
//   2. Entsperren mit neuerem Cloud-Stand: beide Staende kommen zusammen.
//   3. Scheitert der Abgleich, geht der Tresor trotzdem auf, und der neuere
//      Cloud-Stand wird NIE ueberschrieben — auch nicht nach weiterem Speichern
//      und Neuladen.
//   4. Anderes Passwort in der Cloud: dasselbe Verbot.
//   5. „Tresor zurücksetzen" erscheint nur nach einem falschen Passwort.
//
//   node tools/schatten-abgleich.test.mjs
//
// Laeuft mit den echten Funktionen aus der Datei und echter Krypto. Nur
// IndexedDB, localStorage und die Cloud sind Attrappen.

import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SB = readFileSync(new URL('../Assets/js/berichtsheft/schatten-berichtsheft.js', import.meta.url), 'utf8').split('\r\n').join('\n');

let fehler = 0, gesamt = 0;
const ok = (name, bedingung, detail) => {
    gesamt++;
    if (!bedingung) fehler++;
    console.log(`  ${bedingung ? 'ok  ' : 'FAIL'}  ${name}${detail !== undefined ? '   → ' + detail : ''}`);
};

// Top-Level-Funktion: Kopf in Spalte 0, Ende an der ersten Zeile „}".
function funktion(name) {
    let i = SB.indexOf('\nasync function ' + name + '(');
    if (i === -1) i = SB.indexOf('\nfunction ' + name + '(');
    if (i === -1) throw new Error('Funktion fehlt: ' + name);
    const start = i + 1;
    const zeile = SB.slice(start, SB.indexOf('\n', start));
    if (zeile.trimEnd().endsWith('}')) return zeile + '\n';
    return SB.slice(start, SB.indexOf('\n}\n', start) + 3);
}
function konstante(name) {
    const i = SB.indexOf('\nconst ' + name + ' = ');
    if (i === -1) throw new Error('Konstante fehlt: ' + name);
    return SB.slice(i + 1, SB.indexOf(';', i) + 1) + '\n';
}

const NAMEN = ['strToU8', 'u8ToB64', 'b64ToU8', 'deriveKey', 'encrypt', 'decrypt', 'importMasterKey', 'wrapMasterKey',
    'unwrapMasterKey', 'wrongPasswordError', 'unlockVault', 'passwordOpensVault', 'scrubLegacySecrets', 'mergeCloudVault',
    'saveCustomCategories', 'loadCustomCategories', 'stampVault', 'saveVault', 'syncCloudMirror', 'handleUnlock', 'bootVault'];

const kopie = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));

// Ein „Geraet": eigener Speicher, gemeinsame Cloud. neuLaden() = Seite neu oeffnen.
function geraet(cloud) {
    const disk = { meta: null, entries: null, categories: null };
    const ls = new Map();
    const g = { disk, ls, toasts: [], schreibFehler: false };
    g.neuLaden = async () => {
        const el = {};
        g.el = (id) => (el[id] = el[id] || { value: '', textContent: '', style: {}, disabled: false });
        g.offen = false;
        const ctx = vm.createContext({
            crypto: globalThis.crypto, TextEncoder, TextDecoder, btoa, atob, Uint8Array, Math, JSON, Object, Array, String, Date, Map, Set, Error, Promise,
            console: { log() {}, info() {}, warn() {}, error() {} },
            localStorage: { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) },
            document: { getElementById: g.el },
            window: {
                vcPull: async () => kopie(cloud.zeile),
                vcPush: async (m) => { cloud.uploads++; cloud.zeile = kopie(m); return true; },
            },
            showToast: (t) => g.toasts.push(t),
            vsInit: async () => true, vsIsFallback: () => false, vsRequestPersist: async () => true,
            vsGetMeta: async () => kopie(disk.meta),
            vsPutMeta: async (m) => { disk.meta = kopie(m); },
            vsGetEntries: async () => kopie(disk.entries),
            vsPutEntries: async (c) => { if (g.schreibFehler) throw new RangeError('Attrappe: Schreiben scheitert'); disk.entries = kopie(c); },
            vsGetCategories: async () => kopie(disk.categories),
            vsPutCategories: async (c) => { disk.categories = kopie(c); },
            enterApp: () => { g.offen = true; },
        });
        vm.runInContext('function L(de, en) { return de; }\n'
            + 'const STORE_KEY = "schatten_vault"; let derivedKey = null, entries = [], customCategories = [], vaultJournal = [];\n'
            + 'let vaultMeta = null, legacyVault = null, pendingCloudVault = null, legacyHashAbroad = false; let fileMetaCache = new Map();\n'
            + 'function isVaultCloudSyncOn() { return true; } function isTimeBasis(b) { return b === "occurred" || b === "created"; }\n'
            + 'function syncTimeBasisControls() {} function generateCaseId() { return "SB-TEST"; } function initLockScreen() {}\n'
            + 'async function loadJournal() {} async function saveJournal() {} async function sealLegacyFileMetas() { return 0; }\n'
            + 'async function refreshFileMetaCache() {} async function migrateLegacyVault() { throw new Error("v1 nicht im Test"); }\n'
            + ['PBKDF2_ITERATIONS', 'SALT_LENGTH', 'IV_LENGTH'].map(konstante).join('')
            + NAMEN.map(funktion).join('\n')
            + '\nglobalThis.T = { ' + NAMEN.join(', ') + ', lies: () => ({ entries, vaultMeta, pendingCloudVault }),'
            + ' dazu: (e) => { entries.push(e); } };', ctx);
        g.T = ctx.T;
        await g.T.bootVault();
    };
    g.entsperren = async (pw) => {
        g.el('pwInput').value = pw;
        await g.T.handleUnlock();
        await ruhe();
    };
    g.speichern = async (e) => { g.T.lies().entries.push(e); await g.T.saveVault(); await ruhe(); };
    return g;
}
const ruhe = () => new Promise(r => setTimeout(r, 30));   // syncCloudMirror laeuft nach
const eintrag = (id, zeichen, wann) => ({ id, text: 'Ä'.repeat(zeichen / 2), date: '2026-10-01', severity: 'low', category: 'other',
    history: [], createdAt: wann, updatedAt: wann });

const PW = 'richtig-Pferd-Batterie-42';
const HILF = geraet({ zeile: null, uploads: 0 });
await HILF.neuLaden();
const K = HILF.T;

async function tresor(master, pw, eintraege, stand) {
    const salt = crypto.getRandomValues(new Uint8Array(32));
    const kek = await K.deriveKey(pw, salt);
    const key = await K.importMasterKey(master);
    return { v: 2, caseId: 'SB-TEST', salt: K.u8ToB64(salt), wrappedKey: await K.wrapMasterKey(master, kek), updatedAt: stand,
        timeBasis: null, entries: await K.encrypt(JSON.stringify(eintraege), key), categories: null };
}
const lege = (g, t) => { const { entries, categories, ...meta } = t; g.disk.meta = kopie(meta); g.disk.entries = kopie(entries); g.ls.set('schatten_vault', JSON.stringify(t)); };

const ALT = '2026-10-23T22:04:46.069Z', NEU = '2026-12-22T18:52:05.683Z';
const master = () => crypto.getRandomValues(new Uint8Array(32));

console.log('\n1. Grosse Tresore');
{
    let alteFassungScheitert = false;
    try { String.fromCharCode.apply(null, new Uint8Array(3000000)); } catch (e) { alteFassungScheitert = e instanceof RangeError || e.name === 'RangeError'; }
    ok('Gegenprobe: am Stueck laeuft der Stapel bei 3 MB wirklich ueber', alteFassungScheitert);
    for (const n of [0, 1, 32767, 32768, 32769, 65536, 125000, 3000001]) {
        const u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = (i * 31 + 7) & 255;
        const b = K.u8ToB64(u);
        ok(n + ' Byte: Base64 stimmt mit Node ueberein', b === Buffer.from(u).toString('base64'));
    }
    const key = await K.importMasterKey(master());
    const text = 'Überstunden bis 18:30 — '.repeat(120000);
    ok('3 MB Text: verschluesselt und wieder lesbar', await K.decrypt(await K.encrypt(text, key), key) === text, text.length + ' Zeichen');
}

console.log('\n2. Neuerer, groesserer Stand in der Cloud');
{
    const m = master();
    const lokal = [eintrag('a', 60000, ALT), eintrag('b', 30000, ALT)];
    const fern = [eintrag('a', 60000, ALT), Object.assign(eintrag('b', 40000, NEU)), eintrag('c', 30000, NEU)];
    const cloud = { zeile: await tresor(m, PW, fern, NEU), uploads: 0 };
    const g = geraet(cloud);
    lege(g, await tresor(m, PW, lokal, ALT));
    await g.neuLaden();
    ok('Gegenprobe: der neuere Stand ist vorgemerkt', !!g.T.lies().pendingCloudVault);
    await g.entsperren(PW);
    const s = g.T.lies();
    ok('Tresor ist offen', g.offen, g.el('lockError').textContent || 'ohne Fehlertext');
    ok('alle drei Eintraege sind da', s.entries.length === 3, s.entries.map(e => e.id).join(','));
    ok('die neuere Fassung gewinnt, die alte liegt im Verlauf', s.entries.find(e => e.id === 'b').text.length === 20000 && s.entries.find(e => e.id === 'b').history.length === 1);
    ok('Abgleich ist erledigt und hochgeladen', !s.pendingCloudVault && cloud.uploads === 1 && Date.parse(cloud.zeile.updatedAt) > Date.parse(NEU), cloud.uploads + ' Upload');
}

console.log('\n3. Der Abgleich scheitert');
{
    const m = master();
    const cloud = { zeile: await tresor(m, PW, [eintrag('a', 100, ALT), eintrag('neu', 100, NEU)], NEU), uploads: 0 };
    const vorher = JSON.stringify(cloud.zeile);
    const g = geraet(cloud);
    lege(g, await tresor(m, PW, [eintrag('a', 100, ALT)], ALT));
    await g.neuLaden();
    g.schreibFehler = true;
    await g.entsperren(PW);
    ok('Tresor geht trotzdem auf, mit dem lokalen Stand', g.offen && g.T.lies().entries.length === 1);
    ok('der Nutzer erfaehrt es', g.toasts.some(t => t.includes('konnte nicht übernommen werden')));
    g.schreibFehler = false;
    await g.speichern(eintrag('hier', 100, '2026-12-27T01:00:00.000Z'));
    ok('Speichern geht, die Cloud bleibt unberuehrt', JSON.stringify(cloud.zeile) === vorher && cloud.uploads === 0, cloud.uploads + ' Uploads');
    await g.neuLaden();
    ok('nach dem Neuladen ist der Cloud-Stand weiter vorgemerkt', !!g.T.lies().pendingCloudVault);
    await g.entsperren(PW);
    ok('zweiter Anlauf: alles beisammen', g.T.lies().entries.map(e => e.id).sort().join(',') === 'a,hier,neu', g.T.lies().entries.map(e => e.id).join(','));
    ok('und in der Cloud angekommen', cloud.uploads === 1 && !g.disk.meta.cloudHeld);
}
{
    // Drueben nichts Neues, hier aber gespeichert, waehrend der Abgleich offen war.
    const m = master();
    const cloud = { zeile: await tresor(m, PW, [eintrag('a', 100, ALT)], NEU), uploads: 0 };
    const g = geraet(cloud);
    const t = await tresor(m, PW, [eintrag('a', 100, ALT), eintrag('hier', 100, NEU)], ALT);
    lege(g, t);
    g.disk.meta.cloudHeld = true;
    await g.neuLaden();
    await g.entsperren(PW);
    ok('zurueckgehaltene Eintraege werden nachgeladen', cloud.uploads === 1 && !g.disk.meta.cloudHeld);
}

console.log('\n4. Anderes Passwort in der Cloud');
{
    const cloud = { zeile: await tresor(master(), 'ganz-anderes-Passwort-7', [eintrag('x', 100, NEU)], NEU), uploads: 0 };
    const vorher = JSON.stringify(cloud.zeile);
    const g = geraet(cloud);
    lege(g, await tresor(master(), PW, [eintrag('a', 100, ALT)], ALT));
    await g.neuLaden();
    await g.entsperren(PW);
    ok('Tresor geht auf', g.offen);
    await g.speichern(eintrag('b', 100, NEU));
    await g.neuLaden();
    await g.entsperren(PW);
    await g.speichern(eintrag('c', 100, NEU));
    ok('der fremde Tresor in der Cloud wird nicht ueberschrieben', JSON.stringify(cloud.zeile) === vorher && cloud.uploads === 0);
    ok('lokal ist alles gespeichert', g.T.lies().entries.length === 3);
}

console.log('\n5. Meldung beim Entsperren');
{
    const cloud = { zeile: null, uploads: 0 };
    const g = geraet(cloud);
    lege(g, await tresor(master(), PW, [eintrag('a', 100, ALT)], ALT));
    await g.neuLaden();
    await g.entsperren('falsch');
    ok('falsches Passwort: klare Meldung und Link zum Zuruecksetzen', g.el('lockError').textContent === 'Falsches Passwort' && g.el('forgotPasswordLink').style.display === 'block');
    ok('Gegenprobe: der Tresor ist zu', !g.offen);
    g.disk.entries.data = 'AAAA';
    await g.neuLaden();
    await g.entsperren(PW);
    const text = g.el('lockError').textContent;
    ok('technischer Fehler: kein Link zum Zuruecksetzen', !g.offen && g.el('forgotPasswordLink').style.display === 'none');
    ok('technischer Fehler: verstaendlicher Satz statt Systemtext', text.includes('nichts gelöscht') && text.includes('Am Passwort liegt es nicht'), text);
}

console.log(`\n${gesamt - fehler}/${gesamt} bestanden`);
if (gesamt < 25) { console.log('zu wenige Pruefungen gelaufen — Test selbst kaputt?'); process.exit(1); }
process.exit(fehler ? 1 : 0);
