// /freunde/: jeder Zustand der Seite gegen eine Attrappe von MWLPass.freund, DE und EN, dazu die
// Regeln fuer Standalone-Seiten. Aufruf: node tools/freunde-seite.test.mjs
// Die Attrappe antwortet wie supabase/migrations-ausbilder/003_freunde.sql.
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const { JSDOM, VirtualConsole } = createRequire(import.meta.url)('jsdom');

const lies = (p) => readFileSync(p, 'utf8').split('\r\n').join('\n');
let gut = 0, schlecht = 0;
const ok = (b, was) => { if (b) gut++; else { schlecht++; console.log('  FEHLER ' + was); } };

const HTML = lies('pages/freunde/index.html'), JS = lies('Assets/js/freunde.js'), CSS = lies('Assets/css/freunde.css');
const DICT = JSON.parse(lies('tools/i18n/dict/freunde.de.json')), EN = JSON.parse(lies('tools/i18n/dict/freunde.en-overrides.json'));

// ── Attrappe ───────────────────────────────────────────────────────
const TAG = 86400000;
const iso = (n) => new Date(Date.now() + n * TAG).toISOString();
const nur = (n) => iso(n).slice(0, 10);
const leute = (fertig, wartet = 0) => [
    ...Array.from({ length: fertig }, () => ({ zustand: 'fertig', tage: 2, seit: nur(-5), praemie: true })),
    ...Array.from({ length: wartet }, () => ({ zustand: 'wartet', tage: 1, seit: nur(-1), praemie: false }))];
const alsGeworbener = (l) => l.map((g) => ({ ...g, grund: 'eingeladen' }));
const gs = (...t) => t.map((tage, i) => ({ id: 'b' + i, tage, grund: 'geworben', erhalten_am: iso(-i - 1) }));
const st = (o) => ({ ok: true, code: 'K7QPM2XD', freunde: [], praemien_30: 0, praemien_max: 4, gutschriften: [], guthaben_tage: 0, bonus_bis: null, pass_bis: null, eingeladen: null, ...o });
const wartet = { zustand: 'wartet', tage: 1, frist: '2027-01-07T22:59:59+00:00' };

async function seite({ lang = 'de', an = true, url = '', gemerkt = '', stand, annehmen, tag, aktivieren, share = false, werben = true, speicher = true } = {}) {
    // jsdom kann nicht neu laden und meldet den Versuch nur: genau das zaehlen wir
    const vc = new VirtualConsole(), geladen = [];
    vc.on('jsdomError', (e) => { if (/navigation/i.test(e.message)) geladen.push(1); else console.log('  jsdom: ' + e.message); });
    let konto = 'konto-1';
    const dom = new JSDOM(HTML.replace(/<script[\s\S]*?<\/script>/g, '').replace('<html lang="de"', '<html lang="' + lang + '"'), {
        url: 'https://myworklog.de' + (lang === 'en' ? '/en' : '') + '/freunde/' + url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
    const w = dom.window, rufe = [], ereignisse = [], kopiert = [];
    const folge = (v) => { const l = Array.isArray(v) ? v.slice() : [v]; return () => (l.length > 1 ? l.shift() : l[0]); };
    const staende = folge(stand);
    let code = gemerkt;
    const ruf = (name, f) => async (...a) => { rufe.push(name); const r = f(...a); if (r instanceof Error) throw r; return r; };
    const sauber = (s) => { const m = /[?&]c=([^&#]+)/.exec(String(s)); const c = (m ? m[1] : String(s)).replace(/[^A-Za-z0-9]/g, '').toUpperCase(); return /^[A-HJKMNP-Z2-9]{8}$/.test(c) ? c : ''; };
    w.MWLPass = { angemeldet: () => an, kontoId: () => (an ? konto : ''), freund: {
        stand: ruf('stand', staende), tag: ruf('tag', () => tag !== undefined ? tag : { ok: true, gezaehlt: true, ...wartet }), aktivieren: ruf('aktivieren', () => aktivieren),
        annehmen: ruf('annehmen', () => { if (annehmen.ok || !['mail', 'netz'].includes(annehmen.grund)) code = ''; return annehmen; }),
        codeSauber: sauber, codeMerken: (c) => { code = speicher ? sauber(c) : ''; return code; }, gemerkterCode: () => code, codeVergessen: () => { code = ''; } } };
    w.mwlEvent = (n, p) => ereignisse.push(n + ':' + Object.entries(p).map((e) => e.join('=')).join(','));
    w.mwlPassWerben = () => werben;
    w.matchMedia = () => ({ matches: true });
    w.scrollTo = () => {};
    Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { kopiert.push(t); } }, configurable: true });
    if (share) w.navigator.share = async () => {};
    w.QRCode = function (el, o) { w.__qr = o; el.appendChild(w.document.createElement('canvas')); };
    w.QRCode.CorrectLevel = { M: 0 };
    w.eval(JS);   // jsdom loest DOMContentLoaded danach selbst aus
    const ruhe = () => new Promise((r) => setTimeout(r, 15));
    await ruhe();
    const $ = (id) => w.document.getElementById(id);
    const da = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) if (e.hidden) return false; return !!el; };
    return { w, $, da, geladen, wechsel: (id) => { konto = id; w.dispatchEvent(new w.StorageEvent('storage', { key: 'sb-auth' })); }, rufe, ereignisse, kopiert, ruhe, code: () => code, t: (id) => $(id).textContent,
        felder: (id = 'frFelder') => [...$(id).children].map((li) => li.className.replace(/fr-feld|is-neu/g, '').trim().replace('is-', '') + ':' + (li.querySelector('b') ? li.querySelector('b').textContent : 'haken')).join(' '),
        extra: () => w.document.querySelectorAll('#frFelder .fr-extra').length,
        knoepfe: (id) => [...$(id).querySelectorAll('.fr-knopf')].map((k) => k.textContent) };
}

// ── Abgemeldet und eingeladen ──────────────────────────────────────
let s = await seite({ an: false });
ok(s.da(s.$('frAnmelden')) && !s.da(s.$('frLinkBlock')) && !s.da(s.$('frGast')), 'abgemeldet: Anmelden statt Link');
ok(s.$('frAnmeldenA').getAttribute('href') === '/?cloud=login&back=freunde', 'abgemeldet: Rueckweg zu /freunde/');
ok(s.rufe.length === 0, 'abgemeldet: keine Anfrage');

s = await seite({ an: false, url: '?c=h4wnr8tb' });
ok(s.t('frGastTitel') === 'Du bist eingeladen' && s.t('frGastCode') === 'H4WNR8TB' && s.code() === 'H4WNR8TB', 'eingeladen: Titel, Code sichtbar und gemerkt');
ok(s.w.location.search === '', 'eingeladen: Code aus der Adresse genommen');
ok(!s.da(s.$('frWerber')) && !s.da(s.$('frRegelnWerber')), 'eingeladen: Teil fuer Werber verborgen');
s = await seite({ an: false, url: '?c=H4' });
ok(s.$('frCode').open && /unvollständig/.test(s.t('frCodeMeldung')) && !s.da(s.$('frGast')), 'kaputter Link: Code von Hand');

s = await seite({ url: '?c=H4WNR8TB', annehmen: { ok: true, gezaehlt: true, ...wartet }, stand: st({ eingeladen: wartet }) });
ok(s.t('frGastTitel') === 'Der erste Tag ist geschafft' && /Schau morgen wieder rein/.test(s.t('frGastText')), 'neues Konto: Tag 1 von 2');
ok(s.felder('frGastFelder') === 'da:1. leer:2.' && /bis 7\. Januar\./.test(s.t('frGastKlein')), 'neues Konto: ein Stempel, Frist in Berliner Zeit (' + s.t('frGastKlein') + ')');
ok(s.rufe.join() === 'annehmen,stand' && s.da(s.$('frLinkBlock')) && !s.da(s.$('frCode')), 'neues Konto: kann selbst einladen, kein zweiter Code');
ok(s.$('frTitel').getAttribute('aria-level') === '2', 'neues Konto: nur eine Hauptueberschrift');

const ABSAGEN = { alt: /nur für neue Konten/, schon: /schon einmal eingeladen/, code: /gibt es nicht/, selbst: /neueren Kontos/, doppelt: /schon ein Konto/ };
for (const [grund, re] of Object.entries(ABSAGEN)) {
    s = await seite({ url: '?c=H4WNR8TB', annehmen: { ok: false, grund }, stand: st() });
    ok(s.da(s.$('frHinweis')) && re.test(s.t('frHinweis')) && s.da(s.$('frLinkBlock')), 'Absage ' + grund + ': Grund genannt, Link da');
}
s = await seite({ url: '?c=H4WNR8TB', annehmen: { ok: false, grund: 'mail' }, stand: { ok: false, grund: 'mail' } });
ok(/Bestätige zuerst/.test(s.t('frGastTitel')) && s.code() === 'H4WNR8TB', 'Adresse unbestaetigt: Code bleibt gemerkt');
s = await seite({ url: '?c=H4WNR8TB', annehmen: { ok: false, grund: 'schon' }, stand: st({ eingeladen: wartet }) });
ok(!s.da(s.$('frHinweis')) && s.t('frGastTitel') === 'Der erste Tag ist geschafft', 'schon + laufende Einladung: Stand statt Absage');

// ── Der zweite Tag ─────────────────────────────────────────────────
s = await seite({ stand: [st({ eingeladen: wartet }), st({ eingeladen: { zustand: 'fertig', tage: 2 }, gutschriften: alsGeworbener(gs(7)), guthaben_tage: 7 })], tag: { ok: true, gezaehlt: true, zustand: 'fertig', tage: 2 } });
ok(s.rufe.join() === 'stand,tag,stand' && /^Geschafft, 7 Tage/.test(s.t('frGutTitel')) && !s.da(s.$('frGast')), 'zweiter Tag: wird sofort gezaehlt, Gutschrift da');
s = await seite({ stand: st({ eingeladen: wartet }), tag: { ok: true, gezaehlt: false, ...wartet } });
ok(/heute später/.test(s.t('frGastText')) && !/morgen/.test(s.t('frGastText')), 'neuer Tag, noch keine 6 Stunden: heute spaeter');
s = await seite({ stand: st({ eingeladen: { ...wartet, tage: 2 } }), tag: { ok: true, gezaehlt: true, ...wartet, tage: 2 } });
ok(s.t('frGastTitel') === 'Beide Tage geschafft', 'beide Tage da, Gutschrift folgt');
s = await seite({ stand: st({ eingeladen: { zustand: 'abgelaufen', tage: 1 } }) });
ok(/abgelaufen/.test(s.t('frHinweis')), 'abgelaufen: gesagt');

// ── Karte ──────────────────────────────────────────────────────────
const KARTE = [
    [0, 0, 0, 'leer:7 leer:7 leer:7 leer:7', '7 Tage Pass', 1], [1, 1, 1, 'da:7 wartet:7 leer:7 leer:7', '7 Tage Pass', 1],
    [2, 0, 2, 'da:7 da:7 leer:7 leer:7', '14 Tage Pass', 1], [3, 1, 3, 'da:7 da:7 da:7 wartet:7', '21 Tage Pass', 1],
    [4, 1, 4, 'da:7 da:7 da:7 da:9', '30 Tage Pass', 0],
    [2, 0, 3, 'da:7 da:7 leer:7 leer:7', '14 Tage Pass', 1],              // einer herausgefallen, nie ein 9er
    [3, 0, 4, 'da:haken da:haken da:haken leer:7', '30 Tage Pass', 0],    // der 9er liegt noch im Fenster
    [0, 0, 5, 'leer:7 leer:7 leer:7 leer:7', '7 Tage Pass', 1],           // alles herausgefallen: wieder eine neue Karte
    [4, 0, 7, 'da:haken da:haken da:haken da:haken', '30 Tage Pass', 0]];
for (const [n, w, jemals, felder, summe, extra] of KARTE) {
    s = await seite({ stand: st({ freunde: leute(jemals, w), praemien_30: n }) });
    ok(s.felder() === felder && s.t('frSumme') === summe && s.extra() === extra, `Karte ${n} im Fenster, ${jemals} jemals: ${s.felder()} | ${s.t('frSumme')} | extra ${s.extra()}`);
}
ok(/voll/.test(s.t('frStand')) && s.da(s.$('frStand')) && s.da(s.$('frLinkBlock')), 'Monat voll: erklaert, Link bleibt');
s = await seite({ stand: st({ freunde: leute(3), praemien_30: 3 }) });
const vorher = s.w.document.querySelectorAll('.is-neu').length;
s.$('frCodeFeld').value = 'H4WNR8TB';
ok(vorher === 3 && s.w.localStorage.getItem('mwl_freund_stempel') === '3', 'neue Stempel schlagen einmal auf und sind danach gemerkt');

// ── Gutschriften ───────────────────────────────────────────────────
s = await seite({ stand: [st({ gutschriften: gs(9, 7), guthaben_tage: 16 }), st({ gutschriften: gs(7), guthaben_tage: 7, bonus_bis: '2027-01-03T10:00:00Z' })], aktivieren: { ok: true, bis: '2027-01-03T10:00:00Z' } });
ok(s.t('frGutTitel') === 'Du hast 16 Tage Pass gut' && s.knoepfe('frGutListe').join() === 'Jetzt starten,Jetzt starten', 'Gutschriften: Summe und Knoepfe');
s.$('frGutListe').querySelector('button').click(); await s.ruhe();
ok(s.rufe.includes('aktivieren') && s.t('frGutMeldung') === 'Gestartet.' && /bis 3\. Januar 2027/.test(s.t('frGutText')), 'gestartet: bestaetigt, Ende genannt');
s = await seite({ stand: st({ gutschriften: gs(7), guthaben_tage: 7, pass_bis: iso(300) }) });
ok(s.knoepfe('frGutListe').length === 0 && /bleiben gespeichert/.test(s.t('frGutText')), 'Pass laeuft: kein Startknopf, Tage bleiben');
s = await seite({ stand: st({ gutschriften: gs(7), guthaben_tage: 7, bonus_bis: iso(4) }) });
ok(s.knoepfe('frGutListe').join() === 'Anhängen,Zum Berichtsheft', 'Bonus laeuft: anhaengen');
s = await seite({ stand: st({ bonus_bis: iso(4) }) });
ok(/^Dein Pass läuft bis /.test(s.t('frGutTitel')) && s.knoepfe('frGutListe').join() === 'Zum Berichtsheft', 'nur Bonus');
for (const [grund, re] of [['pass', /läuft schon ein Pass/], ['weg', /schon gestartet/], ['netz', /noch da/]]) {
    s = await seite({ stand: st({ gutschriften: gs(7), guthaben_tage: 7 }), aktivieren: { ok: false, grund } });
    s.$('frGutListe').querySelector('button').click(); await s.ruhe();
    ok(re.test(s.t('frGutMeldung')) && !s.$('frGutListe').querySelector('button').disabled, 'Starten abgelehnt: ' + grund);
}
s = await seite({ stand: st() });
ok(!s.da(s.$('frGut')), 'nichts gutgeschrieben: Block weg');

// ── Kein Netz, Teilen, Messpunkte ──────────────────────────────────
s = await seite({ stand: [{ ok: false, grund: 'netz' }, st()] });
ok(s.t('frGastTitel') === 'Keine Verbindung' && !s.da(s.$('frWerber')), 'kein Netz: gesagt');
s.$('frGastKnoepfe').querySelector('button').click(); await s.ruhe();
ok(!s.da(s.$('frGast')) && s.da(s.$('frLinkBlock')), 'kein Netz: zweiter Versuch klappt');
s = await seite({ stand: new Error('kaputt') });
ok(s.t('frGastTitel') === 'Keine Verbindung', 'geworfener Fehler: kein leerer Bildschirm');

s = await seite({ stand: st(), share: true });
const LINK = 'https://myworklog.de/freunde/?c=K7QPM2XD';
s.$('frKopieren').click(); await s.ruhe();
const wa = decodeURIComponent(s.$('frWhatsapp').href);
ok(s.kopiert[0] === LINK && s.t('frKopierenT') === 'Kopiert', 'kopiert genau den Link');
ok(wa.startsWith('https://wa.me/?text=') && wa.endsWith(LINK) && /bekommen wir beide/.test(wa), 'WhatsApp: Link und offener Hinweis, dass beide etwas bekommen');
s.$('frQr').click();
ok(s.w.__qr.text === LINK && s.da(s.$('frQrFeld')) && s.$('frQr').getAttribute('aria-expanded') === 'true', 'QR-Code mit demselben Link');
s.$('frTeilenK').click(); await s.ruhe();
ok(s.da(s.$('frTeilenK')) && s.ereignisse.join() === 'freund:aktion=seite,freund:aktion=kopiert,freund:aktion=qr,freund:aktion=geteilt', 'Messpunkte: nur die Aktion (' + s.ereignisse.join() + ')');
s = await seite({ stand: st(), werben: false });
ok(!s.da(s.$('frTeilenK')) && !s.da(s.$('frPreise')), 'in der App: kein Weg zur Preisseite; ohne share kein Knopf');

// ── Was am 28.12.2026 gefunden wurde ───────────────────────────────
const spaeter = (v, ms) => new Promise((f) => setTimeout(() => f(v), ms));
s = await seite({ stand: [spaeter(st(), 60), st({ eingeladen: wartet })], annehmen: { ok: true, gezaehlt: true, ...wartet } });
s.$('frCodeFeld').value = 'H4WNR8TB';
s.$('frCodeForm').dispatchEvent(new s.w.Event('submit', { cancelable: true, bubbles: true }));
await spaeter(0, 120);
ok(s.rufe.join() === 'stand,annehmen,stand' && s.t('frGastTitel') === 'Der erste Tag ist geschafft', 'Code eingeloest, waehrend die Seite noch laedt: geht nicht verloren (' + s.rufe.join() + ')');
s = await seite({ stand: st({ eingeladen: { zustand: 'fertig', tage: 2 }, gutschriften: gs(7), guthaben_tage: 7 }) });
ok(s.t('frGutTitel') === 'Du hast 7 Tage Pass gut', 'eigene Einladung laengst fertig, neue Tage fuers Einladen: kein „Geschafft“');
s = await seite({ stand: st() });
s.wechsel('konto-1');
ok(s.geladen.length === 0, 'Sitzung nur aufgefrischt: kein Neuladen');
s.wechsel('konto-2');
ok(s.geladen.length === 1, 'anderes Konto in einem anderen Tab: Seite laedt neu');
s = await seite({ an: false, url: '?c=H4WNR8TB', speicher: false });
ok(s.w.location.search === '?c=H4WNR8TB' && s.$('frCodeFeld').value === 'H4WNR8TB' && /speichert auf dieser Seite nichts/.test(s.t('frCodeMeldung')), 'Speicher gesperrt: Code bleibt in der Adresse, und es wird gesagt');
s = await seite({ stand: { ok: false, grund: 'netz' } });
s.$('frGastKnoepfe').querySelector('button').click(); await s.ruhe();
ok(s.w.document.activeElement === s.$('frGastTitel') && s.rufe.length === 2, 'zweiter Versuch scheitert auch: Fokus auf der Meldung');
s = await seite({ stand: st({ eingeladen: wartet }), tag: { ok: false, grund: 'netz' } });
ok(/an einem zweiten Tag/.test(s.t('frGastText')) && !/morgen/.test(s.t('frGastText')), 'heute liess sich nicht zaehlen: kein „Schau morgen wieder rein“');
s = await seite({ stand: st({ gutschriften: gs(7), guthaben_tage: 7 }), aktivieren: { ok: false, grund: 'netz' } });
s.$('frGutListe').querySelector('button').click(); await s.ruhe();
ok(s.w.document.activeElement === s.$('frGutListe').querySelector('button') && !s.w.document.querySelector('.is-reisst'), 'Starten misslingt: Fokus zurueck, Schein wieder ganz');
s = await seite({ stand: st() });
s.$('frQr').click(); s.$('frQr').click();
ok(s.$('frKarte').getAttribute('aria-hidden') === 'false' && s.t('frQrT') === 'QR-Code zeigen' && s.$('frQr').getAttribute('aria-expanded') === 'false', 'QR-Code zurueckgedreht');
await spaeter(0, 800);
ok(!s.da(s.$('frQrFeld')), 'Rueckseite ist nach der Drehung weg');
s = await seite({ stand: st(), lang: 'en' });
s.$('frKopieren').click(); await s.ruhe();
ok(s.kopiert[0] === 'https://myworklog.de/en/freunde/?c=K7QPM2XD', 'EN: Link fuehrt auf die englische Seite');

// ── Englisch ───────────────────────────────────────────────────────
const deutsch = /[äöüßÄÖÜ]|\b(Tage?|und|dein|Karte|ist|noch|bis)\b/;
const EN_FAELLE = [{ an: false, url: '?c=H4WNR8TB' }, { stand: st({ eingeladen: wartet }) }, { stand: st({ eingeladen: wartet }), tag: { ok: true, gezaehlt: false, ...wartet } },
    { stand: st({ freunde: leute(4, 1), praemien_30: 4, gutschriften: gs(9, 7), guthaben_tage: 16 }) }, { stand: st({ freunde: leute(5, 2), praemien_30: 3, bonus_bis: iso(3) }) },
    { stand: st({ gutschriften: gs(7), guthaben_tage: 7, pass_bis: iso(99) }) }, { stand: { ok: false, grund: 'netz' } }, { stand: { ok: false, grund: 'mail' } }, { stand: { ok: false, grund: 'server' } },
    ...Object.keys(ABSAGEN).map((grund) => ({ url: '?c=H4WNR8TB', annehmen: { ok: false, grund }, stand: st() }))];
const IDS = ['frGastTitel', 'frGastText', 'frGastKlein', 'frGastKnoepfe', 'frGastFelder', 'frHinweis', 'frGutTitel', 'frGutText', 'frGutListe', 'frFelder', 'frSummeL', 'frSumme', 'frStand'];
let geprueft = 0;
for (const fall of EN_FAELLE) {
    s = await seite({ ...fall, lang: 'en' });
    // Nur was das Skript schreibt; das feste Markup ist in diesem Test immer deutsch
    const fest = new Set(['frGastTitel', 'frGastText']);
    const texte = IDS.filter((id) => s.da(s.$(id)) || fest.has(id)).map((id) => s.t(id)).filter(Boolean);
    geprueft += texte.length;
    const de = texte.filter((t) => deutsch.test(t));
    ok(!de.length, 'EN ohne deutschen Text: ' + JSON.stringify(de));
}
ok(geprueft > 60, 'EN: es gab ueberhaupt Texte zu pruefen (' + geprueft + ')');
s = await seite({ an: false, lang: 'en' });
ok(s.$('frAnmeldenA').getAttribute('href') === '/en/?cloud=login&back=freunde', 'EN: Anmelden ueber /en/');

const schluessel = Object.entries(DICT).filter(([, v]) => v && typeof v === 'object').flatMap(([g, v]) => Object.keys(v).map((k) => g + '.' + k));
ok(schluessel.length > 25 && schluessel.every((k) => EN[k]), 'Woerterbuch: jeder Text uebersetzt, fehlt: ' + schluessel.filter((k) => !EN[k]));
ok(Object.keys(EN).filter((k) => !k.startsWith('__') && !schluessel.includes(k)).length === 0, 'Woerterbuch: nichts verwaist');
const eintrag = JSON.parse(lies('tools/i18n/pages.config.json')).pages.find((p) => p.id === 'freunde');
ok(eintrag && eintrag.src === 'pages/freunde/index.html' && eintrag.canonicalEn === 'https://myworklog.de/en/freunde/', 'in der i18n-Seitenliste');

// ── Regeln fuer Standalone-Seiten ──────────────────────────────────
ok(/<meta name="robots" content="noindex/.test(HTML), 'noindex');
const karte = ['sitemap.xml'].filter(existsSync).map(lies).join('');
ok(karte.includes('/berichtsheft/') && !karte.includes('/freunde/'), 'nicht in der Sitemap');
const pfade = [...HTML.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((p) => !p.startsWith('#'));
ok(pfade.length > 10 && pfade.every((p) => p.startsWith('/') || p.startsWith('https://myworklog.de')), 'Pfade absolut, nichts Fremdes: ' + pfade.filter((p) => !p.startsWith('/')));
ok(HTML.includes('/pages/footer/footer.html') && /rel="icon"/.test(HTML), 'Fusszeile und Favicon');
const regeln = CSS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(:root|\[data-theme="light"\]) \{[^}]*\}/g, '');
ok(regeln.includes('.fr-karte') && !/#[0-9a-fA-F]{3,8}\b(?=[^{]*;)/.test(regeln), 'CSS: Farben nur als Tokens');
ok(!/overflow(-y)?:\s*hidden/.test(regeln) && regeln.includes('overflow-x: clip'), 'CSS: Seite bleibt scrollbar');
const bild = /\p{Extended_Pictographic}/u;
ok(bild.test(String.fromCodePoint(0x1F600)) && ![HTML, JS, CSS, JSON.stringify(EN)].some((t) => bild.test(t)), 'keine Emojis');
const ids = [...JS.matchAll(/\$\('([A-Za-z]+)'\)/g)].map((m) => m[1]);
ok(ids.length > 40 && ids.every((i) => HTML.includes('id="' + i + '"')), 'jede Id aus dem Skript steht im Markup: ' + ids.filter((i) => !HTML.includes('id="' + i + '"')));

console.log(schlecht ? `\n${schlecht} FEHLER, ${gut} ok` : `freunde-seite: alle ${gut} Pruefungen ok`);
process.exit(schlecht ? 1 : 0);
