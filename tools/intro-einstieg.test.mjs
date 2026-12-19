// Haupteinstieg der Startseite = Berichtsheft (seit 20.12.2026).
//
// Anlass (PostHog, 30 Tage): von 248 Startseiten-Besuchern sahen 144 das Berichtsheft
// nie, nur 4 legten einen Zeiteintrag an. Der Hero fuehrte mit „Direkt loslegen" in die
// Zeiterfassung. Jetzt ist der Hauptknopf ein ECHTER Link auf /berichtsheft/:
//  1. Nur ein <a href="/berichtsheft/"> schreibt i18n-build (localizeLinks) auf
//     /en/berichtsheft/ um. Ein onclick mit location.href bliebe auf Englisch beim
//     deutschen Heft (genau das tat der mobile „Bericht"-Knopf bis 20.12.2026).
//  2. viZumHeft misst per sendBeacon (die Seite entlaedt sofort) und setzt
//     pro_intro_seen, damit der Rueckweg aufs Dashboard fuehrt statt ins Intro.
//  3. Die Zeiterfassung bleibt erreichbar (finishIntro), ebenso der Rundgang.
//
// Der Test fuehrt den ECHTEN landing.js in jsdom aus und loest die Handler aus dem
// Markup aus. Die erste Fassung prueft nur Zeichenketten — Codex baute im Review vier
// Fehler gleichzeitig ein (Handler auf if(false), /en -> /xx, return am Anfang von
// viZumHeft, EN-Beschriftung leer) und sie blieb 24/24 gruen.
//
// Aufruf: node tools/intro-einstieg.test.mjs
// MWL_ROOT=<ordner> zeigt auf eine Kopie (fuer Mutationslaeufe).
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const ROOT = process.env.MWL_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

let fehler = 0, ok = 0;
function pruefe(bed, name) {
  if (bed) { ok++; } else { fehler++; console.error('FEHLER: ' + name); }
}

// Eine frische Seite: Template ohne Skripte, dann der echte landing.js.
// runScripts 'dangerously', damit die onclick-Attribute laufen; die <script>-Bloecke
// des Templates sind vorher entfernt (Theme, PostHog usw. gehoeren nicht zum Test).
function seite(lang) {
  let html = lies('index.template.html').replace(/<script\b[\s\S]*?<\/script>/gi, '');
  if (lang) html = html.replace(/<html lang="[a-z]+"/, '<html lang="' + lang + '"');
  const vc = new VirtualConsole();   // "Not implemented: navigation/canvas" nicht ausgeben
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/', virtualConsole: vc });
  const w = dom.window;
  const ereignisse = [];
  w.mwlEvent = (name, props, opts) => ereignisse.push({ name, props: props || {}, opts: opts || null });
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  // Navigation unterbinden: der Link soll nur seine Handler zeigen, nicht weg
  w.document.addEventListener('click', (e) => e.preventDefault());
  w.eval(lies('components/landing/landing.js'));
  return { w, doc: w.document, ereignisse };
}
const aktionen = (ev) => ev.filter((e) => e.name === 'intro').map((e) => e.props.aktion);
const klick = (w, el, art, knopf) => el.dispatchEvent(new w.MouseEvent(art || 'click', { bubbles: true, cancelable: true, button: knopf || 0 }));

// ── Aufbau (Quelle) ──────────────────────────────────────────────────────────
const S = seite();
const cta = S.doc.querySelector('#viHeroFoot .vi-hero-cta');
const kinder = cta ? [...cta.children] : [];
pruefe(kinder.length === 3, 'Hero hat genau drei Einstiege (Heft, Zeiten, Rundgang), gefunden ' + kinder.length);
const [heft, zeit, tour] = kinder;
pruefe(heft && heft.tagName === 'A' && heft.getAttribute('href') === '/berichtsheft/', 'Erster Einstieg ist <a href="/berichtsheft/">');
pruefe(heft && heft.classList.contains('vi-btn-main') && zeit && !zeit.classList.contains('vi-btn-main'), 'Berichtsheft traegt die Hauptgewichtung, die Zeiterfassung nicht');
pruefe(tour && tour.classList.contains('vi-btn-text'), 'Rundgang ist der leise dritte Weg');
const introKnoepfe = [...S.doc.querySelectorAll('#pro-intro a, #pro-intro button')];
pruefe(introKnoepfe.length > 5, 'Gegenprobe: das Intro hat ueberhaupt Knoepfe (' + introKnoepfe.length + ')');
pruefe(!introKnoepfe.some((k) => /Direkt loslegen/.test(k.textContent)), 'kein „Direkt loslegen" mehr im Intro');

// ── Verhalten: echter landing.js ─────────────────────────────────────────────
pruefe(S.doc.getElementById('pro-intro').style.display === 'block', 'Gegenprobe: das Intro laeuft in der Testseite (display block)');
pruefe(aktionen(S.ereignisse).includes('gestartet'), 'Gegenprobe: die mwlEvent-Attrappe empfaengt Ereignisse (gestartet)');
pruefe(S.w.localStorage.getItem('pro_intro_seen') === null, 'Gegenprobe: vor dem Klick ist das Intro nicht als gesehen markiert');

klick(S.w, heft);
let e = S.ereignisse.find((x) => x.props.aktion === 'verlassen_heft_hero');
pruefe(!!e, 'Klick auf den Heft-Link meldet verlassen_heft_hero (gemeldet: ' + aktionen(S.ereignisse).join(',') + ')');
pruefe(e && e.opts && e.opts.transport === 'sendBeacon', 'verlassen_heft_hero geht per sendBeacon');
pruefe(S.w.localStorage.getItem('pro_intro_seen') === 'true', 'Heft-Link markiert das Intro als gesehen');
pruefe(!aktionen(S.ereignisse).some((a) => /^verlassen_(zeit|hero|ende|skip)$/.test(a)), 'Heft-Link loest keinen Zeiterfassungs-Ausgang aus');

// Zurueck aus dem Heft (Back-Forward-Cache): Intro geht still zu, ohne zweites Ereignis
pruefe(S.doc.getElementById('pro-intro').style.display === 'block', 'Gegenprobe: nach dem Heft-Klick steht das Intro noch (die Seite entlaedt erst)');
const vorher = S.ereignisse.length;
const zeige = (W, persisted) => { const ev = new W.Event('pageshow'); ev.persisted = persisted; W.dispatchEvent(ev); };
zeige(S.w, false);
pruefe(S.doc.getElementById('pro-intro').style.display === 'block', 'normaler pageshow (ohne Cache) laesst das Intro stehen');
zeige(S.w, true);
pruefe(S.doc.getElementById('pro-intro').style.display === 'none', 'Rueckkehr aus dem Cache schliesst das Intro');
pruefe(S.doc.body.style.overflow === '', 'Rueckkehr aus dem Cache gibt das Scrollen frei');
pruefe(S.ereignisse.length === vorher, 'Rueckkehr aus dem Cache meldet kein weiteres Ereignis');
// ... aber nur, wenn das Intro wirklich als gesehen markiert ist
const B = seite();
zeige(B.w, true);
pruefe(B.doc.getElementById('pro-intro').style.display === 'block', 'Cache-Rueckkehr OHNE pro_intro_seen laesst das Intro stehen');
B.w.close();

// Mittelklick (neuer Tab) zaehlt mit, Rechtsklick nicht
const M = seite();
const mHeft = M.doc.querySelector('#viHeroFoot .vi-btn-main');
klick(M.w, mHeft, 'auxclick', 2);
pruefe(!aktionen(M.ereignisse).includes('verlassen_heft_hero'), 'Rechtsklick (auxclick, Taste 2) meldet nichts');
klick(M.w, mHeft, 'auxclick', 1);
pruefe(aktionen(M.ereignisse).includes('verlassen_heft_hero'), 'Mittelklick (auxclick, Taste 1) meldet verlassen_heft_hero');
pruefe(M.w.localStorage.getItem('pro_intro_seen') === 'true', 'Mittelklick markiert das Intro als gesehen');

// Ende des Rundgangs
const E = seite();
const eHeft = E.doc.querySelector('#viEnd a.vi-cta');
pruefe(eHeft && eHeft.getAttribute('href') === '/berichtsheft/', 'Ende: Hauptknopf ist <a href="/berichtsheft/">');
if (eHeft) klick(E.w, eHeft);
e = E.ereignisse.find((x) => x.props.aktion === 'verlassen_heft_ende');
pruefe(e && e.opts && e.opts.transport === 'sendBeacon', 'Ende-Link meldet verlassen_heft_ende per sendBeacon');

// Zeiterfassung: das Intro geht zu, Ausgang verlassen_zeit
const Z = seite();
const zKnopf = Z.doc.querySelector('#viHeroFoot .vi-btn-ghost');
klick(Z.w, zKnopf);
pruefe(aktionen(Z.ereignisse).includes('verlassen_zeit'), 'Zeiten erfassen meldet verlassen_zeit');
pruefe(Z.w.localStorage.getItem('pro_intro_seen') === 'true', 'Zeiten erfassen markiert das Intro als gesehen');
const zEnde = [...Z.doc.querySelectorAll('#viEnd button')].find((b) => /Zeiten erfassen/.test(b.textContent));
pruefe(!!zEnde, 'Ende: „Zeiten erfassen" bleibt als Nebenweg');
await new Promise((r) => setTimeout(r, 1000));
pruefe(Z.doc.getElementById('pro-intro').style.display === 'none', 'nach „Zeiten erfassen" ist das Intro weg (finishIntro lief)');

// Rundgang
const R = seite();
klick(R.w, R.doc.querySelector('#viHeroFoot .vi-btn-text'));
pruefe(aktionen(R.ereignisse).includes('rundgang'), 'Rundgang-Link startet den Rundgang');
pruefe(R.w.localStorage.getItem('pro_intro_seen') === null, 'Rundgang markiert das Intro NICHT als gesehen');

// Mobiler „Bericht"-Knopf: Ziel folgt der Seitensprache. Den Handler aus dem Markup mit
// Attrappen fuer window/document/localStorage ausfuehren (jsdom navigiert nicht).
const mob = S.doc.querySelector('#mobNavInner [data-nav-heft]');
pruefe(!!mob, 'mobiler Bericht-Knopf traegt data-nav-heft');
function mobZiel(lang) {
  const ziel = { location: { href: '' } };
  const gemerkt = {};
  new Function('window', 'document', 'localStorage', mob.getAttribute('onclick'))(ziel, { documentElement: { lang } }, { setItem: (k, v) => { gemerkt[k] = v; } });
  return { href: ziel.location.href, gemerkt };
}
if (mob) {
  const de = mobZiel('de'), en = mobZiel('en');
  pruefe(de.href === '/berichtsheft/', 'mobiler Bericht-Knopf DE -> /berichtsheft/ (ist ' + de.href + ')');
  pruefe(en.href === '/en/berichtsheft/', 'mobiler Bericht-Knopf EN -> /en/berichtsheft/ (ist ' + en.href + ')');
  pruefe(de.gemerkt.sidebar_keep_closed === 'true', 'mobiler Bericht-Knopf behaelt sidebar_keep_closed');
}

// ── Englische Ausgabe (nur wenn gebaut: npm run i18n:build) ──────────────────
const EN = path.join(ROOT, 'pages/en/index.html');
if (existsSync(EN)) {
  const en = new JSDOM(readFileSync(EN, 'utf8')).window.document;
  const text = (sel) => { const el = en.querySelector(sel); return el ? el.textContent.replace(/\s+/g, ' ').trim() : null; };
  const href = (sel) => { const el = en.querySelector(sel); return el ? el.getAttribute('href') : null; };
  pruefe(href('#viHeroFoot .vi-btn-main') === '/en/berichtsheft/', 'EN: Hero-Link zeigt auf /en/berichtsheft/ (ist ' + href('#viHeroFoot .vi-btn-main') + ')');
  pruefe(text('#viHeroFoot .vi-btn-main') === 'Write your report book', 'EN: Hero-Link heisst „Write your report book" (ist ' + text('#viHeroFoot .vi-btn-main') + ')');
  pruefe(text('#viHeroFoot .vi-btn-ghost') === 'Track your hours', 'EN: Nebenweg heisst „Track your hours" (ist ' + text('#viHeroFoot .vi-btn-ghost') + ')');
  pruefe(href('#viEnd a.vi-cta') === '/en/berichtsheft/', 'EN: Ende-Link zeigt auf /en/berichtsheft/');
  pruefe(text('#viEnd a.vi-cta') === 'Write your report book', 'EN: Ende-Link ist uebersetzt (ist ' + text('#viEnd a.vi-cta') + ')');
  pruefe(href('.setup-card__heft a') === '/en/berichtsheft/', 'EN: Link in der Einrichtung zeigt auf /en/berichtsheft/');
  pruefe(text('.setup-card__heft a') === 'Go to the report book', 'EN: Link in der Einrichtung ist uebersetzt (ist ' + text('.setup-card__heft a') + ')');
} else {
  console.log('(pages/en/index.html fehlt — EN-Teil uebersprungen, vorher npm run i18n:build)');
}

for (const x of [S, M, E, Z, R]) x.w.close();
console.log(`intro-einstieg: ${ok} ok, ${fehler} Fehler`);
if (ok === 0) process.exit(1);
process.exit(fehler ? 1 : 0);
