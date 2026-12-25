// Freunde einladen, Browser-Seite (Assets/js/mwl-pass.js, MWLPass.freund) und die Kasse bei
// geschenkten Pass-Tagen (Assets/js/kaufen.js). Die Regeln selbst prueft die Datenbank; hier geht
// es darum, dass kein Tag verloren geht, kein Code haengen bleibt und niemand vom Kaufen abgehalten wird.
//   node tools/freunde-client.test.mjs
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

let gut = 0, schlecht = 0;
const ok = (c, m) => { if (c) { gut++; console.log('  OK    ' + m); } else { schlecht++; console.log('  FAIL  ' + m); } };
const lies = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
const QUELLE = lies('Assets/js/mwl-pass.js'), KAUFEN = lies('Assets/js/kaufen.js'), KASSE_HTML = lies('pages/kaufen/index.html');

const SB = 'sb-fouucibowmukxvweratn-auth-token';
const STUNDE = 3600000, TAG = 86400000, SCHNELL = 40;
const CODE = 'ABCD2345';
const tag = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
const HEUTE = tag(Date.now()), GESTERN = tag(Date.now() - TAG);
const warte = (ms) => new Promise(r => setTimeout(r, ms));
const RPC_FEHLT = { status: 404, body: { code: 'PGRST202', message: 'Could not find the function' } };

// rpc: { freund_tag: antwort | [antwort, …] | 'netz' | {status, body} }, worker: Antwort von /pass/freischalten
function seite({ konto = 'k1', alterTage = 1, speicher = {}, rpc = {}, worker = null, token = () => 'tok', html, quelle = '', pfad = '/berichtsheft/' } = {}) {
    const dom = new JSDOM(html || '<!doctype html><html lang="de"><body></body></html>', { url: 'https://myworklog.de' + pfad, runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window, rufe = [], ereignisse = [], passFrei = [], mess = [];
    if (konto) w.localStorage.setItem(SB, JSON.stringify({ access_token: 'tok', expires_at: Date.now() / 1000 + 3600, user: { id: konto, email: 'a@b.de', created_at: new Date(Date.now() - alterTage * TAG).toISOString() } }));
    // „Kein Pass“ schon bekannt, damit nur die Freunde-Aufrufe zaehlen
    if (konto && !('mwl_pass' in speicher) && !('mwl_pass_kein' in speicher)) speicher = { mwl_pass_kein: konto + ':' + Date.now(), ...speicher };
    for (const [k, v] of Object.entries(speicher)) w.localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    // jsdom feuert load und DOMContentLoaded irgendwann selbst: hier zaehlen nur die Ereignisse des Tests
    const nurEigene = (x) => { if (!x.eigen) x.stopImmediatePropagation(); };
    w.addEventListener('load', nurEigene, true);
    w.document.addEventListener('DOMContentLoaded', nurEigene, true);
    const eigen = (typ) => Object.assign(new w.Event(typ), { eigen: true });
    const echt = w.setTimeout.bind(w);
    w.setTimeout = (f, ms) => echt(f, (ms || 0) / SCHNELL);
    w.scrollTo = () => {};
    w.mwlEvent = (name, p) => mess.push(name + ':' + ((p && p.aktion) || ''));
    w.fetch = async (url, init = {}) => {
        const u = String(url), name = /\/rpc\/(\w+)$/.exec(u);
        rufe.push({ name: name ? name[1] : u.replace('https://ai-proxy.myworklog.de', ''), url: u, init, body: init.body ? JSON.parse(init.body) : null });
        let a = name ? rpc[name[1]] : worker;
        if (Array.isArray(a)) a = a.length > 1 ? a.shift() : a[0];
        if (a === 'netz') throw new TypeError('Failed to fetch');
        if (!a) a = RPC_FEHLT;
        const { status, body } = 'status' in a ? a : { status: 200, body: a };
        await warte(5);
        return { status, ok: status >= 200 && status < 300, json: async () => body };
    };
    w.addEventListener('mwl-freund', e => ereignisse.push(e.detail));
    w.addEventListener('mwl-pass-frei', e => passFrei.push(e.detail));
    w.eval("const SUPABASE_CONFIG = { URL: 'https://sb.test', ANON_KEY: 'anon' };\n" + quelle + QUELLE);
    w.MWLPass.tokenQuelle = async () => token();
    const lsJson = (k) => JSON.parse(w.localStorage.getItem(k) || 'null');
    return { w, eigen, F: w.MWLPass.freund, rufe, ereignisse, passFrei, mess, lsJson,
        namen: () => rufe.map(r => r.name).join(','),
        laden: async (ms = 260) => { w.dispatchEvent(eigen('load')); await warte(ms); } };
}
const mitCode = { mwl_freund_code: { code: CODE, seit: Date.now() } };
// Antwortform wie in 003_freunde.sql: gezaehlt steht in jeder ok-Antwort, frist ist ein Zeitstempel
const wartet = { ok: true, zustand: 'wartet', tage: 1, frist: '2027-01-08T22:59:59+00:00', gezaehlt: true };
let s;

console.log('1. Code');
s = seite({ konto: null });
ok(s.F.codeSauber(' abcd-2345 ') === CODE, 'klein, Strich, Leerzeichen → sauberer Code');
ok(s.F.codeSauber('https://myworklog.de/freunde/?x=1&c=abcd2345#q') === CODE, 'ganzer Link eingefügt → Code daraus');
ok(['ABCD234', 'ABCD23456', 'ABCD234O', 'ABCD2341', 'ILOVEYOU', '', null, '<script>'].every(x => s.F.codeSauber(x) === ''), 'falsche Länge oder I, L, O, 0, 1 → leer');
ok(s.F.codeMerken('abcd2345') === CODE && s.F.gemerkterCode() === CODE, 'gemerkt und wieder gelesen');
ok(s.F.codeMerken('quatsch') === '' && s.F.gemerkterCode() === CODE, 'Unsinn überschreibt den gemerkten Code nicht');
s.w.localStorage.setItem('mwl_freund_code', JSON.stringify({ code: CODE, seit: Date.now() - 14 * TAG - 1000 }));
ok(s.F.gemerkterCode() === '' && s.w.localStorage.getItem('mwl_freund_code') === null, 'nach 14 Tagen verfallen und weggeräumt');
s.F.codeMerken(CODE); s.F.codeVergessen();
ok(s.F.gemerkterCode() === '', 'codeVergessen()');

console.log('2. Annehmen beim Laden');
s = seite({ konto: null, speicher: { ...mitCode } });
await s.laden();
ok(s.rufe.length === 0 && s.F.gemerkterCode() === CODE, 'abgemeldet: keine Anfrage, Code bleibt bis nach der Anmeldung');
ok((await s.F.stand()).grund === 'anmelden' && s.rufe.length === 0, 'abgemeldet: stand() sagt anmelden, ohne Anfrage');
s = seite({ speicher: { ...mitCode }, rpc: { freund_annehmen: wartet, freund_tag: wartet } });
await s.laden();
ok(s.namen() === 'freund_annehmen', 'angemeldet + Code: genau eine Anfrage, kein tag() dazu (Tag der Annahme zählt schon)');
const h = s.rufe[0].init.headers;
ok(s.rufe[0].url === 'https://sb.test/rest/v1/rpc/freund_annehmen' && s.rufe[0].body.p_code === CODE && h.apikey === 'anon' && h.Authorization === 'Bearer tok', 'richtige Adresse, Code, anon-Schlüssel und Sitzung');
ok(s.F.gemerkterCode() === '' && s.lsJson('mwl_freund_tag').tag === HEUTE, 'danach: Code vergessen, Tag gemerkt');
ok(s.ereignisse.length === 1 && s.ereignisse[0].was === 'annehmen' && s.ereignisse[0].zustand === 'wartet', 'Ereignis mwl-freund mit der Antwort');
ok(s.mess.join() === 'freund:angenommen', 'ein Messpunkt „angenommen“');
for (const grund of ['code', 'selbst', 'alt', 'schon', 'doppelt']) {
    s = seite({ speicher: { ...mitCode }, rpc: { freund_annehmen: { ok: false, grund }, freund_tag: { ...wartet, gezaehlt: true } } });
    await s.laden();
    ok(s.F.gemerkterCode() === '' && s.namen() === 'freund_annehmen,freund_tag' && s.mess.join() === 'freund:abgelehnt', 'endgültige Absage „' + grund + '“: Code weg, der heutige Tag zählt trotzdem');
}
for (const [was, a] of [['mail', { ok: false, grund: 'mail' }], ['Funktion fehlt noch (404)', RPC_FEHLT], ['kein Netz', 'netz'], ['Serverfehler ohne JSON', { status: 500, body: null }]]) {
    s = seite({ speicher: { ...mitCode }, rpc: { freund_annehmen: a } });
    await s.laden();
    ok(s.F.gemerkterCode() === CODE && !s.mess.length && s.namen().split(',').every(n => n === 'freund_annehmen') && (was === 'kein Netz' || s.namen() === 'freund_annehmen'), was + ': Code bleibt, kein Messpunkt, keine andere Anfrage (ohne Netz wird derselbe Aufruf wiederholt)');
    ok(a.grund === 'mail' ? s.ereignisse.length === 1 : s.ereignisse.length === 0, was + ': ' + (a.grund === 'mail' ? 'Seite erfährt es' : 'still'));
}
s = seite({ speicher: { ...mitCode } });
await s.laden(); await s.laden();
ok(s.rufe.length === 1, 'DB kennt die Funktion noch nicht: nicht bei jedem Seitenaufruf neu fragen');
await s.F.annehmen(CODE);
ok(s.rufe.length === 2, 'ausdrücklich gerufen geht trotz Pause');
s = seite({ rpc: { freund_annehmen: [wartet, { ok: false, grund: 'schon' }] } });
const [a1, a2] = await Promise.all([s.F.annehmen(CODE), s.F.annehmen('abcd-2345')]);
ok(a1.ok && a2.ok && s.rufe.length === 1, 'Seite und stiller Start gleichzeitig: eine Anfrage, keine falsche Absage „schon“');
for (const [was, a, soll] of [['Tag 2, 6 Stunden noch nicht um', { ...wartet, gezaehlt: false }, 'offen'], ['Tag 2, gezählt', { ok: true, zustand: 'fertig', tage: 2, gezaehlt: true }, 'erledigt']]) {
    s = seite({ speicher: { ...mitCode, mwl_freund_tag: { konto: 'k1', tag: GESTERN, zustand: 'wartet' } }, rpc: { freund_annehmen: a } });
    await s.laden();
    const t = s.lsJson('mwl_freund_tag');
    ok(soll === 'offen' ? t.tag !== HEUTE && t.pause > Date.now() : t.tag === HEUTE && t.zustand === 'fertig', 'derselbe Link noch einmal, ' + was + ': Tag ' + soll);
    ok(!s.mess.length && s.F.gemerkterCode() === '', '… zählt nicht als zweite Annahme, Code ist weg');
}

console.log('3. Tage zählen');
s = seite({ rpc: { freund_tag: { ...wartet, gezaehlt: true } } });
await s.laden(); await s.laden();
ok(s.namen() === 'freund_tag', 'junges Konto: einmal am Tag, nicht bei jedem Laden');
s = seite({ rpc: { freund_tag: { ok: true, zustand: 'keine' } } });
await s.laden(); await s.laden();
ok(s.namen() === 'freund_tag', 'ohne Einladung auch nur einmal am Tag');
s = seite({ alterTage: 17.5, rpc: { freund_tag: { ...wartet, gezaehlt: true } } });
await s.laden();
ok(s.rufe.length === 1, 'Konto 17 Tage alt (am 3. Tag angenommen): der letzte Tag zählt noch');
s = seite({ alterTage: 19, rpc: { freund_tag: wartet } });
await s.laden();
ok(s.rufe.length === 0, 'altes Konto ohne Einladung: keine Anfrage');
s = seite({ alterTage: 60, speicher: { mwl_freund_tag: { konto: 'k1', tag: GESTERN, zustand: 'wartet' } }, rpc: { freund_tag: { ok: true, zustand: 'fertig', tage: 2, gezaehlt: true } } });
await s.laden();
ok(s.namen() === 'freund_tag' && s.ereignisse[0].zustand === 'fertig', 'letzte Antwort „wartet“: weiter anklopfen, egal wie alt das Konto ist');
s.w.localStorage.setItem('mwl_freund_tag', JSON.stringify({ ...s.lsJson('mwl_freund_tag'), tag: GESTERN }));
await s.laden();
ok(s.rufe.length === 1, 'nach „fertig“ ist Schluss, auch am nächsten Tag');
for (const [was, m, soll] of [['„abgelaufen“ gestern', { konto: 'k1', tag: GESTERN, zustand: 'abgelaufen' }, 0], ['„keine“ gestern', { konto: 'k1', tag: GESTERN, zustand: 'keine' }, 1], ['Merkung eines anderen Kontos von heute', { konto: 'k2', tag: HEUTE, zustand: 'fertig' }, 1]]) {
    s = seite({ speicher: { mwl_freund_tag: m }, rpc: { freund_tag: { ok: true, zustand: 'keine' } } });
    await s.laden();
    ok(s.rufe.length === soll, was + ' → ' + soll + ' Anfrage(n)');
}
s = seite({ speicher: { mwl_freund_tag: { konto: 'k1', tag: GESTERN, zustand: 'wartet' } }, rpc: { freund_tag: [{ ...wartet, gezaehlt: false }, { ok: true, zustand: 'fertig', tage: 2, gezaehlt: true }] } });
await s.laden();
let m = s.lsJson('mwl_freund_tag');
ok(m.tag !== HEUTE && m.zustand === 'wartet' && m.pause > Date.now() + 50 * 60000, 'gezaehlt:false (unter 6 Stunden): Tag gilt NICHT als erledigt, eine Stunde Pause');
await s.laden();
ok(s.rufe.length === 1, 'in der Pause keine Anfrage');
s.w.localStorage.setItem('mwl_freund_tag', JSON.stringify({ ...m, pause: Date.now() - 1 }));
await s.laden();
ok(s.rufe.length === 2 && s.lsJson('mwl_freund_tag').zustand === 'fertig', 'nach der Pause am selben Tag noch gezählt');
s = seite({ speicher: { mwl_freund_tag: { konto: 'k1', tag: GESTERN, zustand: 'wartet' } } });
await s.laden();
m = s.lsJson('mwl_freund_tag');
ok(m.zustand === 'wartet' && m.tag === GESTERN && m.pause > Date.now(), 'Serverfehler: Zustand bleibt, nur eine Pause');
let n = 0;
s = seite({ speicher: { mwl_freund_tag: { konto: 'k1', tag: GESTERN, zustand: 'wartet' } }, token: () => (++n < 3 ? '' : 'frisch'), rpc: { freund_tag: { ...wartet, gezaehlt: true } } });
await s.laden(900);
ok(s.rufe.length === 1 && s.rufe[0].init.headers.Authorization === 'Bearer frisch', 'Token beim Laden noch abgelaufen: nach dem Auffrischen kommt der Tag nach');
s = seite({ rpc: { freund_tag: { ...wartet, gezaehlt: true } } });
s.w.document.dispatchEvent(new s.w.Event('visibilitychange'));
await warte(60);
ok(s.namen() === 'freund_tag', 'App über Nacht offen, wieder nach vorn geholt: Tag wird gezählt');

console.log('4. Aktivieren und geschenkte Tage');
const ende = Date.now() + 7 * TAG;
const wAntwort = (mehr = {}) => ({ token: 'neu.sig', bis: ende, passBis: ende, ...mehr });
s = seite({ rpc: { freund_aktivieren: { ok: true, bis: new Date(ende).toISOString() } }, worker: wAntwort({ bonus: true }) });
let r = await s.F.aktivieren('b1');
ok(r.ok && r.frei === true && s.rufe[0].body.p_bonus === 'b1' && s.rufe[1].name === '/pass/freischalten', 'aktivieren → danach holt das Gerät den Pass');
ok(s.w.MWLPass.frei() && s.w.MWLPass.nurBonus() && s.w.MWLPass.passBis() === ende && s.w.localStorage.getItem('mwl_pass_kein') === null, 'Pass offen, als geschenkt erkannt, „kein Pass“-Merkung weg');
ok(s.passFrei.length === 1 && s.passFrei[0].erneuert === false && s.mess.join() === 'freund:aktiviert', 'gilt als neue Freischaltung, ein Messpunkt');
s = seite({ rpc: { freund_aktivieren: { ok: true, bis: 'x' } }, worker: wAntwort() });
r = await s.F.aktivieren('b1');
ok(r.frei && s.w.MWLPass.frei() && !s.w.MWLPass.nurBonus(), 'alter Worker ohne Feld bonus: Pass geht trotzdem auf');
s = seite({ rpc: { freund_aktivieren: { ok: false, grund: 'pass' } }, worker: wAntwort() });
r = await s.F.aktivieren('b1');
ok(!r.ok && r.grund === 'pass' && s.rufe.length === 1 && !s.mess.length, 'laufender Kauf: Absage, kein Pass-Abruf');
s = seite({ rpc: { freund_stand: { ok: true, code: CODE, bonus_bis: new Date(ende).toISOString(), pass_bis: null } }, worker: wAntwort({ bonus: true }) });
await s.F.stand(); await warte(40);
ok(s.w.MWLPass.nurBonus() && s.ereignisse.length === 0, 'auf anderem Gerät aktiviert: stand() holt den Pass, ohne mwl-freund auszulösen');
s = seite({ rpc: { freund_stand: { ok: true, code: CODE, bonus_bis: null, pass_bis: null } }, worker: wAntwort() });
await s.F.stand(); await warte(40);
ok(s.namen() === 'freund_stand', 'Gegenprobe: ohne laufenden Pass kein Abruf');

console.log('5. Stilles Erneuern feiert nicht');
const pass = (mehr) => ({ token: 'alt.sig', quelle: 'konto', bis: ende, passBis: ende, bonus: true, ...mehr });
const frisch = String(Date.now()), alt = String(Date.now() - 2 * STUNDE);
s = seite({ alterTage: 90, speicher: { mwl_pass: pass(), mwl_pass_geprueft: alt }, worker: wAntwort({ bonus: true }) });
await s.laden();
ok(s.namen() === '/pass/freischalten' && s.passFrei.length === 0, 'stündliche Prüfung desselben Pass: kein mwl-pass-frei (sonst ging die Willkommens-Karte auf)');
s = seite({ alterTage: 90, speicher: { mwl_pass: pass({ bis: Date.now() - 1000 }), mwl_pass_geprueft: alt }, worker: wAntwort({ bonus: true }) });
await s.laden();
ok(s.passFrei.length === 1 && s.passFrei[0].erneuert === true, 'Token war abgelaufen: Ereignis ja, aber als erneuert');
s = seite({ alterTage: 90, speicher: { mwl_pass: pass(), mwl_pass_geprueft: alt }, worker: { token: 'k.sig', bis: ende, passBis: ende + 730 * TAG } });
await s.laden();
ok(s.passFrei.length === 1 && s.passFrei[0].erneuert === false && !s.w.MWLPass.nurBonus(), 'anderswo gekauft: neue Freischaltung, nicht mehr nur geschenkt');
const morgen = Date.now() + TAG;
s = seite({ alterTage: 90, speicher: { mwl_pass: pass({ bis: morgen, passBis: morgen }), mwl_pass_geprueft: frisch }, worker: wAntwort() });
await s.laden();
ok(s.rufe.length === 0, 'letzter geschenkter Tag: nicht bei jedem Seitenaufruf nachfragen');
s = seite({ alterTage: 90, speicher: { mwl_pass: pass({ bis: morgen, passBis: morgen + 300 * TAG, bonus: false }), mwl_pass_geprueft: frisch }, worker: wAntwort() });
await s.laden();
ok(s.rufe.length === 1, 'Gegenprobe: läuft nur das Token ab, wird erneuert');
s = seite({ alterTage: 90, speicher: { mwl_pass: pass({ bis: Date.now() - 1000, passBis: Date.now() - 1000 }), mwl_pass_geprueft: frisch }, worker: { status: 404, body: { kein: true } } });
await s.laden();
ok(!s.w.MWLPass.frei() && s.w.localStorage.getItem('mwl_pass') === null, 'Tage vorbei: Freischaltung wird weggeräumt');
ok(seite({ speicher: { mwl_pass: pass({ quelle: 'code' }) } }).w.MWLPass.nurBonus() === false, 'Haupt-Code ist nie „geschenkt“');

console.log('6. Kasse');
async function kasse(speicher, worker, lang = 'de') {
    const html = KASSE_HTML.replace(/<script[^>]*><\/script>/g, '').replace('<html lang="de"', '<html lang="' + lang + '"');
    const x = seite({ alterTage: 90, html, pfad: '/kaufen/', speicher, worker });
    x.w.supabase = { createClient: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 'tok', user: { email: 'a@b.de' } } } }) } }) };
    x.w.eval("function loadSupabase(f) { f(); }\nconst SUPABASE_CONFIG = { URL: 'x', ANON_KEY: 'y' }; const MWLPass = window.MWLPass;\n" + KAUFEN);
    x.w.document.dispatchEvent(x.eigen('DOMContentLoaded'));
    await warte(80);
    return { ...x, ansicht: x.w.document.querySelector('[data-ansicht]:not([hidden])').dataset.ansicht, text: x.w.document.getElementById('kfKonto').textContent };
}
let k = await kasse({ mwl_pass: pass() }, wAntwort({ bonus: true }));
ok(k.ansicht === 'wahl' && !k.w.document.getElementById('kfKaufen').disabled, 'nur geschenkte Tage: Auswahl und Kaufknopf bleiben da');
ok(/geschenkten Pass-Tage laufen bis \d+\. \S+ \d{4}\. Kaufst du jetzt, kommen die restlichen Tage hinten dran\./.test(k.text), 'Satz mit Datum: Resttage bleiben erhalten');
k = await kasse({ mwl_pass: pass() }, wAntwort({ bonus: true }), 'en');
ok(k.ansicht === 'wahl' && /Your free pass days run until \d+ \w+ \d{4}\./.test(k.text) && !/geschenkt/.test(k.text), 'dasselbe auf Englisch');
k = await kasse({ mwl_pass: pass() }, 'netz');
ok(k.ansicht === 'wahl' && /geschenkten/.test(k.text), 'Server nicht erreichbar: Kaufen bleibt trotzdem offen');
k = await kasse({ mwl_pass: pass({ bonus: false, passBis: ende + 700 * TAG }) }, wAntwort());
ok(k.ansicht === 'fertig' && k.rufe.length === 0, 'Gegenprobe: gekaufter Pass zeigt „Dein Pass ist aktiv“');
k = await kasse({ mwl_pass: pass() }, { token: 'k.sig', bis: ende, passBis: ende + 730 * TAG, bonus: false });
ok(k.ansicht === 'fertig', 'inzwischen woanders gekauft: kein zweiter Kauf');
k = await kasse({}, { status: 404, body: { kein: true } });
ok(k.ansicht === 'wahl' && !/geschenkten/.test(k.text), 'ohne Pass: normale Kasse ohne Zusatzsatz');

console.log('Hinweis an den Freund');
{
    const fertig = { ok: true, zustand: 'fertig', tage: 2, frist: wartet.frist, gezaehlt: true };
    const hinweis = async (antwort, opt = {}, app = true, gut = 7) => {
        const x = seite({ rpc: { freund_tag: antwort, freund_stand: { ok: true, guthaben_tage: gut } }, ...opt }), toasts = [];
        x.w.showToast = (...arg) => toasts.push(arg);
        if (app) x.w.MWLPassMarke = {};
        await x.laden();
        return { toasts, rufe: x.namen() };
    };
    let h = await hinweis(fertig);
    ok(h.toasts.length === 1 && h.toasts[0][0] === '7 Tage Pass gehören dir' && /Freunde einladen/.test(h.toasts[0][1]), 'App: zweiter Tag geschafft, Hinweis mit Weg zum Starten');
    h = await hinweis(fertig, {}, false);
    ok(h.toasts.length === 1 && h.toasts[0][2].label === 'Ansehen' && typeof h.toasts[0][2].onClick === 'function', 'Berichtsheft: Hinweis mit Knopf');
    h = await hinweis(wartet);
    ok(h.toasts.length === 0 && h.rufe.includes('freund_tag'), 'Gegenprobe: erster Tag, gefragt, aber kein Hinweis');
    h = await hinweis(fertig, { speicher: { mwl_pass: { token: 'k.sig', bis: Date.now() + 5 * TAG, passBis: Date.now() + 5 * TAG, quelle: 'konto', bonus: true }, mwl_pass_geprueft: String(Date.now()) } });
    ok(h.toasts.length === 0 && h.rufe.includes('freund_tag'), 'Tage laufen schon: kein Hinweis mehr');
    h = await hinweis(fertig, {}, true, 0);
    ok(h.toasts.length === 0 && h.rufe.includes('freund_stand'), 'Tage schon verbraucht (zweites Geraet): kein Hinweis');
}

console.log(`\nfreunde-client: ${gut} ok, ${schlecht} fehlgeschlagen`);
process.exit(schlecht || !gut ? 1 : 0);
