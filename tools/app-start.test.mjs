// ═══ APP-START TEST ═══
// Shortcuts am App-Symbol, waehlbare Startseite, Einladung zur App (Zeiterfassung und Berichtsheft).
// Laeuft gegen die echten Dateien in jsdom. Zu jeder "zeigt nichts"-Pruefung gehoert ein Fall, der zeigt.
import { readFileSync, existsSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';

const lies = (p) => readFileSync(p, 'utf8').split('\r\n').join('\n');
let gut = 0, schlecht = 0;
const ok = (b, text) => { if (b) { gut++; console.log('  ✓ ' + text); } else { schlecht++; console.log('  ✗ ' + text); } };
const warte = (ms) => new Promise((f) => setTimeout(f, ms));
const TAG = 864e5;

function seite({ url = 'https://myworklog.de/', html = '', lang = 'de', app = false, ua, speicher = {}, sitzung = {} } = {}) {
  const dom = new JSDOM('<!DOCTYPE html><html lang="' + lang + '"><head></head><body>' + html + '</body></html>',
    { url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
  const w = dom.window;
  if (ua) Object.defineProperty(w.navigator, 'userAgent', { value: ua });
  w.matchMedia = (q) => ({ matches: app && /standalone/.test(q), addEventListener() {} });
  for (const k in speicher) w.localStorage.setItem(k, speicher[k]);
  for (const k in sitzung) w.sessionStorage.setItem(k, sitzung[k]);
  w.__ereignisse = [];
  w.mwlEvent = (n, p) => w.__ereignisse.push([n, p]);
  return w;
}
const lade = (w, datei) => w.eval(lies(datei));

// ── 1. Manifest ──────────────────────────────────────────────────────────────
console.log('\n1. Shortcuts im Manifest');
{
  const m = JSON.parse(lies('manifest.json'));
  ok(m.shortcuts.length === 4, 'vier Shortcuts, mehr zeigt Android nicht');
  ok(m.shortcuts[0].url.startsWith('/berichtsheft/'), 'das Berichtsheft steht an erster Stelle');
  ok(m.shortcuts.every((s) => s.short_name.length <= 12), 'jeder Kurzname passt (hoechstens 12 Zeichen)');
  const icons = m.shortcuts.flatMap((s) => s.icons);
  ok(icons.length === 8 && icons.every((i) => {
    const p = '.' + i.src;
    if (!existsSync(p)) return false;
    const b = readFileSync(p);
    return b.toString('latin1', 1, 4) === 'PNG' && b.readUInt32BE(16) + 'x' + b.readUInt32BE(20) === i.sizes;
  }), 'alle acht Symbole liegen als PNG in der angegebenen Groesse da');
  ok(m.shortcuts.every((s) => s.icons.map((i) => i.purpose).sort().join() === 'any,maskable'), 'je Shortcut eine normale und eine randlose Fassung');
  const leser = lies('components/core/app-shortcuts.js'), intro = lies('components/landing/landing.js');
  const aktionen = m.shortcuts.map((s) => (/action=(\w+)/.exec(s.url) || [])[1]).filter(Boolean);
  ok(aktionen.length === 2 && aktionen.every((a) => /action=\((\?:)?([\w|]+)\)/.exec(leser)[2].split('|').includes(a)), 'jede Aktion hat einen Empfaenger (' + aktionen.join() + ')');
  ok(aktionen.every((a) => /action=\(\?:([\w|]+)\)/.exec(intro)[1].split('|').includes(a)), 'das Intro stellt sich keinem Shortcut in den Weg');
}

// ── 2. Rueckfall im Kopf der Startseite ──────────────────────────────────────
console.log('\n2. Startseite der App, Rueckfall im Kopf');
{
  const skripte = lies('index.template.html').match(/<script>[\s\S]*?<\/script>/g).map((s) => s.slice(8, -9));
  const kopf = skripte.find((s) => s.includes("getItem('mwl_app_start')"));
  const lauf = (search, wahl, gesehen, pfad = '/') => {
    let ziel = null;
    const s = new Map(gesehen ? [['mwl_start', '1']] : []);
    new Function('location', 'localStorage', 'sessionStorage', kopf)(
      { search, pathname: pfad, replace: (u) => { ziel = u; } },
      { getItem: () => wahl }, { getItem: (k) => s.get(k) ?? null, setItem: (k, v) => s.set(k, v) });
    return ziel;
  };
  const ANDROID = '?utm_source=android&utm_medium=twa', PWA = '?utm_source=pwa&utm_medium=homescreen';
  ok(lauf(ANDROID, 'berichtsheft') === '/berichtsheft/' + ANDROID, 'Android-App startet im Berichtsheft, Herkunft bleibt dran');
  ok(lauf(PWA, 'en/berichtsheft') === '/en/berichtsheft/' + PWA, 'installierte Web-App startet im englischen Berichtsheft');
  ok(lauf(PWA, 'en/zeiterfassung') === '/en/' + PWA, 'englische Zeiterfassung bleibt englisch');
  ok(lauf(ANDROID, null) === null && lauf(ANDROID, 'zeiterfassung') === null, 'ohne Wahl oder mit Zeiterfassung bleibt alles wie bisher');
  ok(lauf('', 'berichtsheft') === null, 'ein Link auf "/" fuehrt weiter zur Zeiterfassung');
  ok(lauf('?action=start&utm_source=pwa_shortcut', 'berichtsheft') === null, 'der Shortcut zur Stempeluhr wird nicht umgeleitet');
  ok(lauf(ANDROID, 'berichtsheft', true) === null, 'nur einmal je Sitzung');
  ok(lauf(ANDROID, 'toString') === null, 'ein fremder Wert leitet nirgendwohin');
  ok(lauf(ANDROID, 'berichtsheft', false, '/en/') === null, 'nur von "/" aus, genau wie im Service Worker');
  const zuordnung = (q) => /\{ ?'berichtsheft'[^}]*\}/.exec(q)[0].split(' ').join('');
  ok(zuordnung(kopf) === zuordnung(lies('service-worker.js')), 'Kopf und Service Worker kennen dieselben Ziele');
}

// ── 3. seitenwechsel.js: Wahl und offene App ─────────────────────────────────
console.log('\n3. Wahl speichern, Shortcut bei offener App');
{
  const mitCache = (w) => { const c = new Map(); w.Response = class { constructor(t) { this.t = t; } };
    w.caches = { open: async () => ({ put: async (k, r) => c.set(k, r.t), delete: async (k) => c.delete(k) }) }; return c; };
  let w = seite(); mitCache(w); lade(w, 'Assets/js/seitenwechsel.js');
  ok(w.mwlInApp === false, 'im Browser-Tab ist mwlInApp falsch');
  w = seite({ app: true, lang: 'en' }); let c = mitCache(w); lade(w, 'Assets/js/seitenwechsel.js');
  w.mwlAppStart.setzen('berichtsheft'); await warte(5);
  ok(w.mwlInApp === true && w.localStorage.getItem('mwl_app_start') === 'en/berichtsheft' && w.mwlAppStart.lesen() === 'berichtsheft', 'die Wahl merkt sich die Sprache, gelesen wird ohne');
  ok(c.get('/app-start') === 'en/berichtsheft', 'der Service Worker bekommt dieselbe Wahl');
  w = seite({ app: true, url: 'https://myworklog.de/?utm_source=android&utm_medium=twa' }); c = mitCache(w); c.set('/app-start', 'berichtsheft');
  lade(w, 'Assets/js/seitenwechsel.js'); await warte(5);
  w = seite({ app: true }); const c2 = mitCache(w); c2.set('/app-start', 'berichtsheft');
  lade(w, 'Assets/js/seitenwechsel.js'); await warte(5);
  ok(!c2.has('/app-start'), 'das gilt auf jeder Seite, nicht erst beim naechsten App-Start');
  w = seite({ app: true }); const c3 = mitCache(w); lade(w, 'Assets/js/seitenwechsel.js');
  w.eval('Storage.prototype.setItem = function () { throw new Error("voll"); }');
  ok(w.mwlAppStart.setzen('berichtsheft') === false && !c3.has('/app-start'), 'voller Speicher wird gemeldet statt verschluckt');
  const vonApp = (ref) => { const q = seite(); Object.defineProperty(q.document, 'referrer', { value: ref }); mitCache(q); lade(q, 'Assets/js/seitenwechsel.js'); return q.mwlInApp; };
  ok(vonApp('android-app://de.myworklog.app/') === true, 'die Android-App wird am Absender erkannt');
  ok(vonApp('android-app://com.google.android.googlequicksearchbox/') === false, 'wer aus der Google-App kommt, ist nicht in unserer App');
  ok(!c.has('/app-start'), 'sind die Daten geloescht, vergisst auch der Service Worker die Wahl');

  const quelle = lies('Assets/js/seitenwechsel.js');
  // Ein Fenster mit Empfaenger; melde(adresse, ms) spielt einen Tipp auf einen Shortcut nach.
  const fensterMit = (von, { sitzung = {}, modal = false, ja = true, hier = true } = {}) => {
    let empf, fort = null; const getan = [];
    const loc = new URL(von);
    const speicher = new Map(Object.entries(sitzung));
    const fenster = { mwlEvent() {}, appShortcutPruefen: hier ? (s) => getan.push(s) : undefined,
      appConfirm: (t) => { getan.push(t); return Promise.resolve(ja); }, launchQueue: { setConsumer: (f) => { empf = f; } }, open() {}, matchMedia: () => ({ matches: true }), addEventListener() {} };
    fenster.window = fenster;
    const ort = { get href() { return loc.href; }, set href(u) { fort = u; }, origin: loc.origin, pathname: loc.pathname, search: loc.search, hostname: loc.hostname };
    let t = 1e6; const Uhr = { now: () => t };
    try {
      new Function('window', 'document', 'location', 'navigator', 'localStorage', 'sessionStorage', 'caches', 'Response', 'Date', 'matchMedia', quelle)(
        fenster, { referrer: '', documentElement: { lang: 'de' }, addEventListener() {},
          getElementById: () => ({ classList: { contains: () => modal } }) }, ort, {},
        { getItem: () => null, setItem() {} }, { getItem: (k) => speicher.get(k) ?? null, setItem: (k, v) => speicher.set(k, v) }, { open: async () => ({ put() {}, delete() {} }) }, class {}, Uhr, fenster.matchMedia);
    } catch (e) { return 'FEHLER ' + e.message; }
    if (!empf) return 'kein Empfaenger';
    const melde = (nach, ms = 5000) => { t = 1e6 + ms; fort = null; empf({ targetURL: nach }); return fort; };
    return { melde, getan, speicher, fort: () => fort };
  };
  const ziel = (von, nach, ms) => { const f = fensterMit(von); return f.melde ? f.melde(nach, ms) : f; };
  const M = 'https://myworklog.de';
  ok(ziel(M + '/', M + '/berichtsheft/?utm_source=pwa_shortcut') === M + '/berichtsheft/?utm_source=pwa_shortcut', 'offene Zeiterfassung: der Shortcut wechselt ins Berichtsheft');
  const START = M + '/?action=start&utm_source=pwa_shortcut', HEFT = M + '/berichtsheft/?utm_source=pwa_shortcut';
  let f = fensterMit(M + '/');
  ok(f.melde(START) === null && f.getan.join() === '?action=start&utm_source=pwa_shortcut', 'offene Zeiterfassung: Einstempeln wirkt sofort und laedt nichts neu');
  ok(ziel(M + '/', HEFT, 200) === HEFT, 'ein Shortcut gleich nach dem Oeffnen geht nicht verloren');
  f = fensterMit(HEFT);
  ok(f.melde(HEFT, 100) === null && f.speicher.get('mwl_launch') === HEFT, 'die Meldung zum Laden der Seite selbst zaehlt nicht');
  f = fensterMit(M + '/', { sitzung: { mwl_launch: START } });
  ok(f.melde(START, 100) === null && f.getan.length === 0, 'beim Neuladen wird nicht noch einmal eingestempelt');
  f.melde(START, 9000);
  ok(f.getan.length === 1, 'ein spaeterer Tipp auf denselben Shortcut wirkt');
  ok(fensterMit(M + '/aufgaben/', { hier: false }).melde(START) === START, 'von einer anderen Seite aus geht es zur Zeiterfassung');
  ok(ziel(M + '/', M + '/?nfc=1') === M + '/?nfc=1' && ziel(M + '/', M + '/#p2p=x') === M + '/#p2p=x', 'andere Adressen mit Inhalt (NFC, Sync) kommen an');
  f = fensterMit(M + '/', { modal: true, ja: false }); f.melde(HEFT); await warte(1);
  ok(f.fort() === null && f.getan.join() === 'Änderungen verwerfen?', 'wird gerade ein Eintrag bearbeitet, fragt die App vorher');
  f = fensterMit(M + '/', { modal: true, ja: true }); f.melde(HEFT); await warte(1);
  ok(f.fort() === HEFT, 'und wechselt nach dem Ja');
  ok(ziel(M + '/berichtsheft/', M + '/berichtsheft/?utm_source=pwa_shortcut') === null, 'im offenen Berichtsheft wird nichts neu geladen');
  ok(ziel(M + '/berichtsheft/', M + '/?utm_source=pwa&utm_medium=homescreen') === null, 'ein Tipp auf das App-Symbol wirft nichts weg');
  ok(ziel(M + '/', 'https://boese.example/berichtsheft/') === null, 'fremde Adressen werden nie geoeffnet');
}

// ── 4. Stempeluhr und Eintrag ────────────────────────────────────────────────
console.log('\n4. Shortcuts tun etwas');
{
  const lauf = (url, timer, app = true, speicher = {}, offen) => {
    const w = seite({ url, app, speicher });
    w.mwlInApp = app; w.__tat = [];
    w.eval('var timer = ' + JSON.stringify(timer) + ';');
    w.timerAction = (a) => w.__tat.push('uhr:' + a);
    w.dnOpenEntry = (tag) => w.__tat.push('eintrag:' + tag);
    w.showCustomMessage = (t) => w.__tat.push(t);
    lade(w, 'components/core/app-shortcuts.js');
    w.appShortcutPruefen(offen);
    return w;
  };
  const U = 'https://myworklog.de/?action=start&utm_source=pwa_shortcut';
  let w = lauf(U, { running: false, log: [] });
  ok(w.__tat.join() === 'uhr:start,Stempeluhr gestartet' && w.location.search === '', 'startet die Stempeluhr und raeumt die Adresse auf');
  w = lauf(U, { running: true, start: Date.now(), log: [{ type: 'start', time: Date.now() }] });
  ok(w.__tat.join() === 'Die Stempeluhr läuft schon', 'laeuft sie schon, wird nichts doppelt gestartet');
  w = lauf(U, { running: false, log: [{ type: 'start', time: 1 }] });
  ok(w.__tat.join() === 'uhr:start,Pause beendet', 'aus der Pause geht es weiter');
  w = lauf(U, { running: false, log: [] }, false);
  ok(w.__tat.length === 0, 'im Browser startet ein Link keine Stempeluhr');
  w = lauf('https://myworklog.de/?action=new', { running: false, log: [] }); await warte(600);
  ok(w.__tat.join() === 'eintrag:' + new Date().toLocaleDateString('sv'), 'oeffnet den neuen Eintrag mit dem heutigen Tag');
  w = lauf('https://myworklog.de/', { running: false, log: [] }, true, { mwl_entry_draft: '{}' }, '?action=new'); await warte(20);
  ok(w.__tat.join() === 'eintrag:undefined', 'ein angefangener Eintrag behaelt seinen Tag');
  w = lauf('https://myworklog.de/?nfc=1', { running: false, log: [] }, true, {}, '?action=start');
  ok(w.__tat[0] === 'uhr:start' && w.location.search === '?nfc=1', 'bei offener App bleibt die Adresse, wie sie ist');

  // Zweites Fenster: die Uhr laeuft schon woanders
  const quelle = lies('components/core/timer.js');
  const a = quelle.indexOf('    function timerAusAnderemFenster()'), b = quelle.indexOf('\n    }\n', a) + 6;
  w = seite({ html: '<div id="timerBox"></div>', speicher: { tg_timer: JSON.stringify({ start: 800, paused: 0, running: true, breakTime: 0 }), tg_timer_log: '[{"action":"start","time":800}]' } });
  w.eval('var timer = { running: false, start: 0, paused: 0, log: [] }, laeufe = 0; function timerRun() { laeufe++; } function displayTimerTime() {} function renderTimerLogBar() {}\n' + quelle.slice(a, b) + '\nwindow.__t = () => ({ timer, laeufe });');
  w.timerAusAnderemFenster(); w.timerAusAnderemFenster();
  ok(w.__t().timer.running && w.__t().timer.start === 800 && w.__t().timer.log.length === 1 && w.__t().laeufe === 1, 'startet die Uhr in einem anderen Fenster, uebernimmt dieses den Beginn');
  ok(lies('components/core/init-app.js').includes("e.key === 'tg_timer_log') timerAusAnderemFenster()"), 'und zwar sobald der Browser es meldet');
}

// ── 5. Einladung in der Zeiterfassung ────────────────────────────────────────
console.log('\n5. Einladung in der Zeiterfassung');
{
  const q = lies('components/core/onboarding.js');
  const a = q.indexOf('// ===== APP INSTALLIEREN ====='), b = q.indexOf('// ===== PWA OFFLINE-DATEN TRACKING =====');
  if (a < 0 || b < a) throw new Error('Marker in onboarding.js nicht gefunden');
  const lauf = async (speicher, { frage = 'dismissed', klick, inzwischen } = {}) => {
    const w = seite({ html: '<div id="pwaInstallBanner"></div><div id="pwaInstallSection" hidden></div>', speicher: { pwa_total_time_ms: String(31 * 60000), ...speicher } });
    Object.defineProperty(w.document, 'hidden', { value: false });
    w.eval(q.slice(a, b) + '\nwindow.__klick = { ja: pwaInstallBannerInstall, nein: pwaInstallBannerNein };');
    if (inzwischen) w.localStorage.setItem(inzwischen, 'true');
    if (frage) { const e = new w.Event('beforeinstallprompt'); e.prompt = () => {}; e.userChoice = Promise.resolve({ outcome: frage }); w.dispatchEvent(e); }
    if (klick) await w.__klick[klick]();
    w.da = w.__ereignisse.some((x) => x[1].aktion === 'angezeigt');
    return w;
  };
  let w = await lauf({});
  ok(w.da && !w.document.getElementById('pwaInstallSection').hidden, 'nach 30 Minuten und mit installierbarem Browser erscheint sie');
  ok(+w.localStorage.getItem('pwa_banner_dismissed') > Date.now() - 1e4, 'einmal gezeigt beginnt die Ruhe, auch ohne Klick');
  w = await lauf({}, { frage: null });
  ok(!w.da && w.document.getElementById('pwaInstallSection').hidden, 'iPhone und Firefox sehen weder Banner noch Knopf');
  ok(!(await lauf({ pwa_total_time_ms: '60000' })).da, 'nicht nach einer Minute');
  ok(!(await lauf({ pwa_banner_dismissed: String(Date.now() - 10 * TAG) })).da, 'zehn Tage spaeter ist noch Ruhe');
  ok((await lauf({ pwa_banner_dismissed: String(Date.now() - 61 * TAG) })).da, 'nach 60 Tagen darf sie wieder');
  ok(!(await lauf({ pwa_banner_never: 'true' })).da, 'ein Nein gilt fuer immer');
  ok(!(await lauf({}, { inzwischen: 'pwa_banner_never' })).da, 'auch ein Nein, das erst in einem anderen Tab kam');
  ok((await lauf({}, { klick: 'nein' })).localStorage.getItem('pwa_banner_never') === 'true', '"Nein danke" wird gemerkt');
}

// ── 6. Berichtsheft ──────────────────────────────────────────────────────────
console.log('\n6. Hinweis und Frage im Berichtsheft');
{
  const FERTIG = [{ status: 'complete' }];
  const lauf = async ({ app = false, reports = FERTIG, speicher = {}, sitzung = {}, frage = 'accepted', extra = '', sofort = true, ...rest } = {}) => {
    const w = seite({ url: 'https://myworklog.de/berichtsheft/', app, speicher, sitzung, ...rest,
      html: '<div class="container">' + extra + '<section class="hf-jahr"><h2>Dein Jahr</h2></section><span id="reportCount">0</span></div>' });
    w.IntersectionObserver = class { constructor(f) { this.f = f; } observe() { w.__sehen = () => this.f([{ isIntersecting: true }]); if (sofort) w.__sehen(); } disconnect() {} };
    Object.defineProperty(w.document, 'readyState', { value: 'loading', configurable: true });
    w.eval('var reports = ' + JSON.stringify(reports) + '; var L = (de) => de; var __m = []; function bhMess(a) { __m.push(a); }');
    w.mwlInApp = app;
    w.mwlAppStart = { lesen: () => (w.localStorage.getItem('mwl_app_start') || ''), setzen: (v) => { if (rest.voll) return false; w.localStorage.setItem('mwl_app_start', v); return true; } };
    // Stylesheets laedt jsdom nicht: als geladen melden
    const an = w.document.head.appendChild.bind(w.document.head);
    w.document.head.appendChild = (e) => { an(e); if (e.rel === 'stylesheet') w.setTimeout(() => e.onload(), 0); return e; };
    lade(w, 'Assets/js/berichtsheft/bh-app.js');
    w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
    if (frage) { const e = new w.Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => {}; e.userChoice = Promise.resolve({ outcome: frage }); w.dispatchEvent(e); }
    await warte(20);
    w.karte = w.document.querySelector('.bh-app');
    return w;
  };
  const stand = (o) => ({ mwl_app_hinweis: JSON.stringify(o) });

  let w = await lauf();
  ok(w.karte && w.karte.parentElement.className === 'hf-jahr' && w.eval('__m').join() === 'app_hinweis_gesehen', 'mit einem fertigen Bericht steht der Hinweis unter dem Stapel');
  ok(!!w.document.querySelector('link[rel=manifest]'), 'das Manifest haengt an der Seite, sonst gaebe es nichts zu installieren');
  ok(!(await lauf({ frage: null })).karte, 'ohne installierbaren Browser kein Hinweis');
  ok(!(await lauf({ reports: [{ status: 'incomplete' }] })).karte, 'nicht vor dem ersten fertigen Bericht');
  ok(!(await lauf({ reports: [{ status: 'complete', source: 'ihk-import' }] })).karte, 'importierte Wochen zaehlen nicht');
  ok(!(await lauf({ speicher: { mwl_twa: '1' } })).karte, 'wer die Android-App hat, sieht ihn nicht');
  ok(!(await lauf({ speicher: { pwa_banner_never: 'true' } })).karte, 'ein Nein in der Zeiterfassung gilt auch hier');
  ok(!!(await lauf({ speicher: stand({ tage: 3, zuletzt: '2026-01-01' }) })).karte && !(await lauf({ speicher: stand({ tage: 4, zuletzt: '2026-01-01' }) })).karte, 'an vier Tagen, dann nie wieder');
  w = await lauf({ reports: [] });
  const vorher = !!w.karte;
  w.eval('reports.push({ status: "complete" })'); w.document.getElementById('reportCount').textContent = '1'; await warte(20);
  ok(!vorher && !!w.document.querySelector('.bh-app'), 'er kommt, sobald der erste Bericht gespeichert ist');
  w = await lauf({ sofort: false }); w.localStorage.setItem('pwa_banner_never', 'true'); w.__sehen();
  ok(!w.document.querySelector('.bh-app'), 'ein Nein aus einem anderen Tab nimmt auch eine schon gebaute Karte weg');
  w = await lauf(); w.karte.querySelector('.bh-app-zu').click();
  ok(!w.document.querySelector('.bh-app') && w.localStorage.getItem('pwa_banner_never') === 'true', 'das Kreuz schliesst fuer immer');
  w = await lauf(); w.karte.querySelector('.bh-app-ja').click(); await warte(5); w.dispatchEvent(new w.Event('appinstalled')); await warte(5);
  ok(w.localStorage.getItem('mwl_app_start') === 'berichtsheft' && /startet mit deinem Berichtsheft/.test(w.karte.textContent), 'hier installiert heisst: die App startet mit dem Heft');
  w = await lauf({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' });
  ok(!w.karte && !w.document.querySelector('link[rel=manifest]'), 'auf dem iPhone bleibt alles, wie es war');

  const APP = { app: true, frage: null, sitzung: { mwl_start: '1' } };
  w = await lauf({ ...APP, speicher: { mwl_app_wege: '1' } });
  ok(w.karte && /immer mit dem Berichtsheft starten/.test(w.karte.textContent), 'beim zweiten Umweg ueber die Zeiterfassung fragt die App');
  w.karte.querySelector('.bh-app-ja').click();
  ok(w.localStorage.getItem('mwl_app_start') === 'berichtsheft' && /Gestalten/.test(w.karte.textContent), 'Ja wird gemerkt und sagt, wo man es aendert');
  ok(w.sessionStorage.getItem('mwl_app_gefragt') === '1' && !(await lauf({ ...APP, sitzung: { mwl_start: '1', mwl_app_gefragt: '1' }, speicher: { mwl_app_wege: '5' } })).karte, 'sie fragt je App-Start nur einmal, auch nach dem Neuladen');
  w = await lauf({ ...APP, speicher: { mwl_app_wege: '1' }, voll: true }); w.karte.querySelector('.bh-app-ja').click();
  ok(/nicht speichern/.test(w.karte.textContent) && !w.eval('__m').includes('app_start_ja'), 'kann der Browser nichts speichern, steht das da statt „Gemerkt“');
  w = await lauf(APP);
  ok(!w.karte && w.localStorage.getItem('mwl_app_wege') === '1', 'beim ersten Mal zaehlt sie nur');
  ok(!(await lauf({ ...APP, speicher: { mwl_app_wege: '5', mwl_app_start: 'zeiterfassung' } })).karte, 'wer entschieden hat, wird nicht mehr gefragt');
  ok(!(await lauf({ ...APP, sitzung: {}, speicher: { mwl_app_wege: '5' } })).karte, 'wer ueber den Shortcut kommt, wird nicht gefragt');
  ok(!(await lauf({ ...APP, speicher: { mwl_app_wege: '5', ...stand({ fragen: 3 }) } })).karte, 'nach drei Starts ohne Antwort gibt sie auf');
  ok(!(await lauf({ ...APP, speicher: { mwl_app_wege: '5' }, extra: '<aside class="pass-aktion"></aside>' })).karte, 'steht schon ein Hinweis oben, wartet sie');
}

console.log('\n' + gut + '/' + (gut + schlecht) + ' bestanden');
process.exit(schlecht ? 1 : 0);
