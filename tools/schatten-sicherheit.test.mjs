#!/usr/bin/env node
// ═══ SCHATTEN-BERICHTSHEFT: SICHERHEITSZUSAGEN ═══
//
// Prueft, was /schatten-berichtsheft/sicherheit/ verspricht, gegen den Code:
//   1. Es wird kein Passwort-Pruefwert mehr geschrieben (bis 9.9.12 lag dort
//      ein ungesalzenes SHA-256 — 1,5 Mio. Mal schneller zu raten als PBKDF2).
//   2. Ob ein Passwort stimmt, entscheidet allein das Auspacken (GCM-Tag).
//   3. Datei-Metadaten (Name, Typ, Vorschaubild) liegen nur versiegelt vor.
//   4. Der Passwortmesser faellt auf das haeufigste Muster nicht herein, der
//      Generator liefert, was die Doku ausrechnet.
//   5. Auf einem Geraet mit Tresor laedt die Seite keine fremde Bibliothek.
//   6. Nutzertext ist fuer die Laufzeit-Uebersetzung tabu (translate="no").
//   7. KI mit mehr Rechten: was die Doku-Seite zusagt.
//   8. Startseite: die Probe-Verschluesselung rechnet echt und behauptet
//      nichts Falsches, das Startskript speichert und sendet nichts, und die
//      Erklaerung liegt vollstaendig im Sperrbild.
//
//   node tools/schatten-sicherheit.test.mjs
//
// Die Krypto laeuft ECHT (Node-WebCrypto, 600.000 Runden) — der Lauf dauert
// deshalb einige Sekunden.

import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { JSDOM, VirtualConsole } from 'jsdom';

const lies = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
const ohneKommentare = (js) => js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

let fehler = 0, gesamt = 0;
const ok = (name, bedingung, detail) => {
    gesamt++;
    if (!bedingung) fehler++;
    console.log(`  ${bedingung ? 'ok  ' : 'FAIL'}  ${name}${detail !== undefined ? '   → ' + detail : ''}`);
};

const SB = lies('Assets/js/berichtsheft/schatten-berichtsheft.js');
const SB_CODE = ohneKommentare(SB);

// Eine Top-Level-Funktion herausschneiden: einzeilig (endet in derselben
// Zeile auf "}") oder bis zur ersten Zeile, die nur aus "}" besteht — die
// Datei hat Einrueckung 0 fuer Top-Level-Funktionen.
function funktion(name) {
    const re = new RegExp('^(?:async )?function ' + name + '\\s*\\(', 'm');
    const t = SB.match(re);
    if (!t) throw new Error('Funktion fehlt: ' + name);
    const zeilenEnde = SB.indexOf('\n', t.index);
    const ersteZeile = SB.slice(t.index, zeilenEnde);
    if (ersteZeile.trimEnd().endsWith('}')) return ersteZeile + '\n';
    const bis = SB.indexOf('\n}\n', t.index);
    return SB.slice(t.index, bis + 3);
}
function konstante(name) {
    const m = SB.match(new RegExp('^const ' + name + ' = ([^;]+);', 'm'));
    if (!m) throw new Error('Konstante fehlt: ' + name);
    return `const ${name} = ${m[1]};\n`;
}

// ── 1. Kein Passwort-Pruefwert ───────────────────────────────────────────────
console.log('\n1. Kein Passwort-Pruefwert');
{
    const stellen = SB_CODE.split('\n').filter(z => z.includes('pwHash'));
    ok('es gibt ueberhaupt Stellen, die pwHash erwaehnen (Altlast-Erkennung)', stellen.length > 0, stellen.length);
    const schreibend = stellen.filter(z => /pwHash\s*:/.test(z) || /\.pwHash\s*=[^=]/.test(z) || /\[['"]pwHash['"]\]\s*=[^=]/.test(z));
    ok('nirgends wird pwHash geschrieben', schreibend.length === 0, schreibend.map(z => z.trim()).join(' | ') || 'keine');
    ok('beim Entsperren wird er entfernt', /delete vaultMeta\.pwHash/.test(SB_CODE));
    ok('kein SHA-256 ueber das Passwort', !/digest\(\s*['"]SHA-256['"]\s*,\s*strToU8\(\s*(password|pw|passwort)\b/i.test(SB_CODE));

    const VC = ohneKommentare(lies('Assets/js/berichtsheft/vault-cloud.js'));
    ok('Cloud-Upload leert die Spalte pw_hash', /pw_hash:\s*null/.test(VC));
    const leser = VC.split('\n').filter(z => /\bpw_hash\b/.test(z) && !/pw_hash:\s*null/.test(z));
    ok('vom Server kommt nur die Tatsache, nicht der Wert', leser.length === 1 && /altlastPwHash:\s*!!r\.pw_hash/.test(leser[0]),
       leser.map(z => z.trim()).join(' | '));
}

// ── 2.–4. Echte Krypto in einer Sandbox ──────────────────────────────────────
const NAMEN = ['strToU8', 'u8ToB64', 'b64ToU8', 'deriveKey', 'encrypt', 'decrypt', 'importMasterKey', 'wrapMasterKey',
    'unwrapMasterKey', 'passwordOpensVault', 'sealFileMeta', 'openFileMeta', 'estimatePwBits', 'calcPwStrength',
    'pwRandomIndex', 'generatePassphrase'];
const quelle = 'function L(de, en) { return de; }\nlet derivedKey = null;\n' +
    ['PBKDF2_ITERATIONS', 'SALT_LENGTH', 'IV_LENGTH', 'PW_COMMON_PARTS'].map(konstante).join('') +
    NAMEN.map(funktion).join('\n') +
    '\nglobalThis.T = { ' + NAMEN.join(', ') + ', PBKDF2_ITERATIONS, SALT_LENGTH, IV_LENGTH,' +
    ' setKey(k) { derivedKey = k; } };';
const ctx = vm.createContext({ crypto: globalThis.crypto, TextEncoder, TextDecoder, btoa, atob, Uint8Array, Uint32Array, Math, JSON, Object, Array, String });
vm.runInContext(quelle, ctx);
const T = ctx.T;

console.log('\n2. Passwortpruefung durch Auspacken');
{
    ok('600.000 Runden PBKDF2', T.PBKDF2_ITERATIONS === 600000, T.PBKDF2_ITERATIONS);
    ok('32 Byte Salz', T.SALT_LENGTH === 32, T.SALT_LENGTH);
    ok('96-Bit-Zufallswert fuer GCM', T.IV_LENGTH === 12, T.IV_LENGTH);

    const salt = crypto.getRandomValues(new Uint8Array(32));
    const kek = await T.deriveKey('richtig-Pferd-Batterie-42', salt);
    const master = crypto.getRandomValues(new Uint8Array(32));
    const v2 = { salt: T.u8ToB64(salt), wrappedKey: await T.wrapMasterKey(master, kek) };
    ok('v2: richtiges Passwort oeffnet', await T.passwordOpensVault('richtig-Pferd-Batterie-42', v2) === true);
    ok('v2: falsches Passwort oeffnet nicht', await T.passwordOpensVault('richtig-Pferd-Batterie-43', v2) === false);

    const v1 = { salt: T.u8ToB64(salt), entries: await T.encrypt('[]', kek) };
    ok('v1: richtiges Passwort oeffnet', await T.passwordOpensVault('richtig-Pferd-Batterie-42', v1) === true);
    ok('v1: falsches Passwort oeffnet nicht', await T.passwordOpensVault('falsch', v1) === false);
    ok('ohne Salz: nein statt Ausnahme', await T.passwordOpensVault('richtig-Pferd-Batterie-42', { wrappedKey: v2.wrappedKey }) === false);

    const mk = await T.importMasterKey(master);
    ok('Hauptschluessel ist nicht auslesbar', mk.extractable === false);
    let exportiert = true;
    try { await crypto.subtle.exportKey('raw', mk); } catch (e) { exportiert = false; }
    ok('exportKey auf den Hauptschluessel scheitert', exportiert === false);
}

console.log('\n3. Versiegelte Datei-Metadaten');
{
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    T.setKey(key);
    const meta = { id: 'f1', size: 48213, createdAt: '2026-12-12T09:00:00.000Z', name: 'Chef_Lager_Samstag.jpg', mime: 'image/jpeg', thumb: 'data:image/jpeg;base64,QUJDREVG' };
    const rec = await T.sealFileMeta(meta);
    ok('nur id, size, createdAt, sealed liegen offen', JSON.stringify(Object.keys(rec).sort()) === JSON.stringify(['createdAt', 'id', 'sealed', 'size']),
       Object.keys(rec).join(','));
    const roh = JSON.stringify(rec);
    ok('Dateiname steht nicht im Datensatz', !roh.includes('Chef_Lager') && !roh.includes('Samstag'));
    ok('Vorschaubild steht nicht im Datensatz', !roh.includes('QUJDREVG') && !roh.includes('image/jpeg'));
    const auf = await T.openFileMeta(rec);
    ok('Rundweg liefert Name, Typ, Vorschau zurueck', auf.name === meta.name && auf.mime === meta.mime && auf.thumb === meta.thumb);

    T.setKey(await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));
    const fremd = await T.openFileMeta(rec);
    ok('fremder Schluessel: neutraler Platzhalter statt Absturz', fremd && fremd.name === 'Datei' && fremd.thumb === null, fremd && fremd.name);
}

console.log('\n4. Passwortmesser und Generator');
{
    const b = (pw) => T.estimatePwBits(pw);
    ok('„Sommer2024" (Wort + Jahreszahl) hoechstens 30 Bit', b('Sommer2024') <= 30, b('Sommer2024'));
    ok('„Passwort123!" unter 28 Bit', b('Passwort123!') < 28, b('Passwort123!'));
    ok('„Sommer2024" reicht nicht fuer einen Tresor (Stufe < 2)', T.calcPwStrength('Sommer2024') < 2, T.calcPwStrength('Sommer2024'));
    ok('acht zufaellige Zeichen gelten als gut', T.calcPwStrength('Gl7#kQ2v') >= 3, b('Gl7#kQ2v'));

    const vorschlaege = Array.from({ length: 40 }, () => T.generatePassphrase());
    const form = /^[A-Z][a-z]{3}-[A-Z][a-z]{3}-[A-Z][a-z]{3}-[A-Z][a-z]{3}-[0-9]{2}$/;
    ok('Vorschlag hat die dokumentierte Form (4 × 2 Silben + 2 Ziffern)', vorschlaege.every(v => form.test(v)), vorschlaege[0]);
    ok('Vorschlaege wiederholen sich nicht', new Set(vorschlaege).size === vorschlaege.length);
    ok('jeder Vorschlag gilt als stark', vorschlaege.every(v => T.calcPwStrength(v) >= 4));
    // Die Doku rechnet 90^8 · 100 Moeglichkeiten. Stimmt das Alphabet nicht
    // mehr, stimmt auch die Zahl „rund 460.000 Jahre" nicht mehr.
    const gen = funktion('generatePassphrase');
    const C = (gen.match(/C = '([a-z]+)'/) || [])[1], V = (gen.match(/V = '([a-z]+)'/) || [])[1];
    const konsonanten = C ? new Set((C + 'x').split('')).size : 0;
    ok('18 Konsonanten × 5 Vokale je Silbe', konsonanten === 18 && V && V.length === 5, `${konsonanten} × ${V && V.length}`);
}

// ── 5. Keine fremden Skripte auf einem Geraet mit Tresor ─────────────────────
console.log('\n5. Statistik nur ohne Tresor');
{
    const phInit = lies('Assets/js/ph-init.js');
    const lauf = (url, marker) => {
        const d = new JSDOM('<!doctype html><html><body><script></script></body></html>', { url, runScripts: 'outside-only' });
        if (marker) d.window.localStorage.setItem(marker, '1');
        d.window.eval(phInit);
        return d.window;
    };
    const mitTresor = lauf('https://myworklog.de/schatten-berichtsheft/', 'schatten_tresor_da');
    ok('mit Tresor-Marke: PostHog wird nicht geladen', typeof mitTresor.posthog === 'undefined');
    const enTresor = lauf('https://myworklog.de/en/schatten-berichtsheft/', 'schatten_tresor_da');
    ok('auch auf /en/ nicht', typeof enTresor.posthog === 'undefined');
    const alterSpiegel = lauf('https://myworklog.de/schatten-berichtsheft/', 'schatten_vault');
    ok('alter Spiegel ohne Marke zaehlt auch als Tresor', typeof alterSpiegel.posthog === 'undefined');

    const ohne = lauf('https://myworklog.de/schatten-berichtsheft/', null);
    const init = ohne.posthog && ohne.posthog._i && ohne.posthog._i[0];
    ok('ohne Tresor: PostHog wird geladen (Gegenprobe)', !!init);
    ok('ohne Tresor: keine Sitzungsaufzeichnung', init && init[1] && init[1].disable_session_recording === true);
    ok('ohne Tresor: keine Umfragen', init && init[1] && init[1].disable_surveys === true);
    const anderswo = lauf('https://myworklog.de/berichtsheft/', 'schatten_tresor_da');
    ok('die Marke wirkt nur auf der Tresor-Seite', !!(anderswo.posthog && anderswo.posthog._i));
    ok('die Doku-Seite selbst wird normal gezaehlt', !!(lauf('https://myworklog.de/schatten-berichtsheft/sicherheit/', 'schatten_tresor_da').posthog));

    const seite = lies('pages/schatten-berichtsheft/index.html');
    const beacon = seite.split('<script>').find(s => s.includes('cloudflareinsights') || s.includes('beacon.min.js'));
    ok('es gibt einen Cloudflare-Beacon-Block', !!beacon);
    ok('der Beacon fragt vorher nach dem Tresor', !!beacon && beacon.indexOf('schatten_tresor_da') !== -1 &&
       beacon.indexOf('schatten_tresor_da') < beacon.indexOf('createElement'));
    const fremd = [...seite.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]).filter(s => !s.startsWith('/'));
    ok('keine Skript-Datei von fremden Servern im Markup', fremd.length === 0, fremd.join(', ') || 'keine');
    // In enterApp(), nicht in unlockVault(): Anlegen laeuft an unlockVault vorbei,
    // und genau dort fehlte die Marke bis zum Browser-Test am 12.12.2026.
    ok('die Marke steht dort, wo Anlegen UND Entsperren vorbeikommen',
       /localStorage\.setItem\(\s*'schatten_tresor_da'/.test(ohneKommentare(funktion('enterApp'))));
    const wege = ['handleSetup', 'handleUnlock'].filter(n => /\benterApp\(\)/.test(funktion(n)));
    ok('Anlegen und Entsperren rufen beide enterApp()', wege.length === 2, wege.join(', '));
}

// ── 6. Nutzertext ist fuer die Uebersetzung tabu ─────────────────────────────
console.log('\n6. Nutzertext bleibt unveraendert');
{
    const rt = lies('Assets/js/i18n-runtime.js');
    const d = new JSDOM('<!doctype html><html lang="en"><body><div id="a"></div></body></html>',
        { url: 'https://myworklog.de/en/schatten-berichtsheft/', runScripts: 'outside-only', pretendToBeVisual: true });
    d.window.eval(rt);
    const a = d.window.document.getElementById('a');
    a.innerHTML = '<article><span class="lbl">Samstag</span><div class="entry-text" translate="no">Zweiter Samstag im Monat</div></article>';
    await new Promise(r => setTimeout(r, 120));
    ok('UI-Wort wird uebersetzt (Gegenprobe)', a.querySelector('.lbl').textContent === 'Saturday', a.querySelector('.lbl').textContent);
    ok('Eintragstext bleibt wie geschrieben', a.querySelector('.entry-text').textContent === 'Zweiter Samstag im Monat',
       a.querySelector('.entry-text').textContent);
    a.querySelector('.entry-text').appendChild(d.window.document.createTextNode(' Samstag'));
    await new Promise(r => setTimeout(r, 120));
    ok('auch nachgeschobener Text darin bleibt', a.querySelector('.entry-text').textContent.endsWith(' Samstag'));

    const karte = funktion('entryCardHtml');
    ok('Eintragskarte markiert den Text', karte.includes('class="entry-text" translate="no"'));
    ok('Eintragskarte markiert die Zeugen', /Witnesses:'\) \+ '<span translate="no">'/.test(karte));
}

console.log('\n7. KI mit mehr Rechten: Zusagen der Doku-Seite');
{
    const KB = ohneKommentare(lies('Assets/js/berichtsheft/ki-briefkasten.js'));
    const DOC = lies('pages/schatten-berichtsheft/sicherheit/index.html');
    const fristen = (KB.match(/const KI_FRISTEN = \[([^\]]+)\]/) || [])[1];
    ok('Fristen 1, 7, 30 Tage wie auf der Seite', fristen === '1, 7, 30', fristen);
    ok('Seite nennt genau diese Fristen', DOC.includes('Du wählst einen Tag, sieben oder 30 Tage.'));
    ok('Papierkorb 30 Tage', /const KI_PAPIERKORB_TAGE = 30;/.test(KB));
    const kopie = KB.slice(KB.indexOf('function kiKopieBauen'), KB.indexOf('\n}\n', KB.indexOf('function kiKopieBauen')));
    ok('es gibt eine Kopie-Funktion zu pruefen', kopie.length > 200, kopie.length);
    ok('Kopie traegt keine Anhaenge, nur ihre Zahl', !/attachments:|\.attachments\)?\s*[,}]\s*$/m.test(kopie) && /anhaenge: \(e\.attachments \|\| \[\]\)\.length/.test(kopie));
    ok('Kopie traegt keine Chronik', !/vaultJournal|journal/i.test(kopie));
    ok('Zeugen nur auf Wunsch', /zeugen: r\.zeugen !== false \? \(e\.witnesses \|\| \[\]\) : \[\]/.test(kopie));
    ok('Umfang 30/90 Tage waehlbar', /r\.umfang === '30'/.test(kopie) && /r\.umfang === '90'/.test(kopie));
    ok('Kopie wird fuer den Server versiegelt, nie im Klartext geschrieben', /kiLesekopieVersiegeln\(daten, kiKonto\)/.test(KB) && !/kopieSchreiben\(daten/.test(KB));
    ok('ausgefuehrt wird nur mit eigenem Siegel', /kiAuspacken\(zeile\.rechte_siegel, derivedKey\)/.test(KB) && !/zeile\.(aendern|loeschen)\b/.test(KB));
    ok('nur Auftraege nach dem Einschalten zaehlen', /t >= seit && t <= Date\.parse\(kiRechte\.bis\)/.test(KB));
    ok('Ausschalten und Tresor-Loeschen nehmen die Kopie mit', /freigabeLoeschen/.test(KB.slice(KB.indexOf('async function kiAusschalten'))) && /vcKi\.freigabeLoeschen/.test(SB_CODE));
    ok('Seite hat Abschnitt und Datenfluss-Zeile', DOC.includes('id="ki-rechte"') && DOC.includes('id="dfKiLesen"') && DOC.includes('href="#ki-rechte"'));
    const KR = lies('Assets/js/ki-krypto.js');
    const fest = (KR.match(/const KI_LESE_SCHLUESSEL = (\{[^}]+\});/) || [])[1] || '';
    ok('fester Lese-Schluessel der Seite ist nur oeffentlich (kein d)', /x: '[A-Za-z0-9_-]{43}'/.test(fest) && !/\bd:/.test(fest), fest.slice(0, 40));
}

console.log('\n8. Startseite: Probe-Verschluesselung und Aufbau');
{
    const ST = lies('Assets/js/berichtsheft/schatten-start.js');
    const ST_CODE = ohneKommentare(ST);
    ok('Gegenprobe: das Startskript hat Code', ST_CODE.includes('crypto.subtle') && ST_CODE.length > 2000, ST_CODE.length);
    ok('Probe-Schluessel ist ein Zufallsschluessel, nicht extrahierbar',
       ST_CODE.includes("generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt'])") && !ST_CODE.includes('deriveKey') && !ST_CODE.includes('PBKDF2'));
    const verboten = ['localStorage', 'sessionStorage', 'indexedDB', 'fetch(', 'XMLHttpRequest', 'sendBeacon', 'derivedKey', 'vsPut', 'mwlEvent', 'posthog'];
    const treffer = verboten.filter(w => ST_CODE.includes(w));
    ok('Startskript speichert nichts, sendet nichts, fasst den Tresor nicht an', treffer.length === 0, treffer.join(', '));
    const ivSb = (SB.match(/const IV_LENGTH = (\d+);/) || [])[1];
    ok('Probe nutzt dieselbe IV-Laenge wie der Tresor', ivSb === '12' && ST_CODE.includes('new Uint8Array(' + ivSb + ')'), ivSb);

    const HTML = lies('pages/schatten-berichtsheft/index.html');
    const doc = new JSDOM(HTML).window.document;
    const ls = doc.getElementById('lockScreen');
    const teile = ['.lock-cipher', '.sb-stage', '.sb-pair', '.sb-crypt', '.sb-cta', '#page-footer'];
    const draussen = teile.filter(sel => !doc.querySelector(sel) || !ls.contains(doc.querySelector(sel)));
    ok('alle Teile der Erklaerung liegen im Sperrbild (kein verirrtes </div>)', draussen.length === 0, draussen.join(', '));
    const app = doc.getElementById('mainApp');
    ok('die Tresor-App liegt daneben, nicht darin', !!app && !ls.contains(app));
    ok('Geheimtext ist fuer die Uebersetzung tabu', (doc.getElementById('sbCryptOut') || { getAttribute: () => '' }).getAttribute('translate') === 'no');
    ok('kein Geraeterahmen mehr', !HTML.includes('sb-frame'));
    ok('Seite laedt das Startskript', HTML.includes('src="/Assets/js/berichtsheft/schatten-start.js'));
    const satz = 'Der Schlüssel dieser Probe ist ein Zufallswert';
    ok('Seite sagt, dass der Probe-Schluessel nicht vom Passwort kommt', HTML.includes(satz));

    const bilder = [...ls.querySelectorAll('img')];
    ok('es gibt Aufnahmen zu pruefen', bilder.length >= 4, bilder.length);
    const ohne = bilder.filter(i => !i.getAttribute('alt') || !i.getAttribute('width') || !i.getAttribute('height'));
    ok('jede Aufnahme hat Alt-Text und Masse', ohne.length === 0, ohne.map(i => i.getAttribute('src')).join(', '));
    const masse = (datei) => {
        const b = readFileSync(datei);
        const t = b.toString('ascii', 12, 16);
        if (t === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
        if (t === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
        const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1];
    };
    const falsch = [];
    for (const i of bilder) {
        const pfad = new URL('..' + i.getAttribute('src').split('?')[0], import.meta.url);
        if (!existsSync(pfad)) { falsch.push(i.getAttribute('src') + ' fehlt'); continue; }
        const [w, h] = masse(pfad);
        if (String(w) !== i.getAttribute('width') || String(h) !== i.getAttribute('height')) falsch.push(i.getAttribute('src') + ' ist ' + w + 'x' + h);
    }
    ok('jede Aufnahme liegt im Repo, width/height = echte Pixel', falsch.length === 0, falsch.join('; '));

    // Echt laufen lassen: jsdom + Node-WebCrypto. reduce = true, damit der
    // Geheimtext ohne Animation sofort dasteht.
    const KLAR = 'Bis 18:30 geblieben';
    const d = new JSDOM('<!doctype html><body><div id="lockScreen"><div class="lock-hero"><canvas class="lock-cipher"></canvas></div>'
        + '<textarea id="sbCryptIn">' + KLAR + '</textarea><div id="sbCryptOut"></div><code id="sbCryptIv"></code><code id="sbCryptLen"></code>'
        + '<button id="sbCryptAgain"></button></div></body>', { runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
    const w = d.window;
    w.matchMedia = () => ({ matches: true });
    try { Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true }); } catch (e) { /* bleibt jsdom-crypto */ }
    w.TextEncoder = TextEncoder;
    ok('Gegenprobe: die Sandbox hat WebCrypto', !!(w.crypto && w.crypto.subtle));
    w.eval(ST);
    const warteAuf = async (fn) => { for (let i = 0; i < 60; i++) { if (fn()) return true; await new Promise(r => setTimeout(r, 50)); } return false; };
    const aus = w.document.getElementById('sbCryptOut');
    await warteAuf(() => aus.textContent.length > 10);
    const g1 = aus.textContent;
    const hex = g1.split(' ').join('');
    const len = new TextEncoder().encode(KLAR).length;
    ok('Probe zeigt Geheimtext = Klartext + 16 Byte Pruefwert, nur Hex', hex.length === 2 * (len + 16) && /^[0-9a-f]+$/.test(hex), hex.length + ' Zeichen');
    ok('Klartext steht nicht im Geheimtext', !g1.includes('18:30') && !g1.includes('geblieben'));
    ok('Zufallswert hat 12 Byte', w.document.getElementById('sbCryptIv').textContent.split(' ').join('').length === 24);
    ok('Byte-Zahl = IV + Geheimtext + Pruefwert', w.document.getElementById('sbCryptLen').textContent === String(12 + len + 16), w.document.getElementById('sbCryptLen').textContent);
    w.document.getElementById('sbCryptAgain').click();
    await warteAuf(() => aus.textContent !== g1);
    ok('gleicher Text, neuer Zufallswert: anderer Geheimtext (wie die Seite sagt)', aus.textContent !== g1 && aus.textContent.length === g1.length);
    w.close();
}

console.log(`\n${gesamt - fehler}/${gesamt} bestanden`);
if (gesamt < 40) { console.log('zu wenige Pruefungen gelaufen — Test selbst kaputt?'); process.exit(1); }
process.exit(fehler ? 1 : 0);
