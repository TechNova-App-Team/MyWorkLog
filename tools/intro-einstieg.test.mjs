// Haupteinstieg der Startseite = Berichtsheft (seit 20.12.2026).
//
// Anlass (PostHog, 30 Tage): von 248 Startseiten-Besuchern sahen 144 das Berichtsheft
// nie, nur 4 legten einen Zeiteintrag an. Der Hero fuehrte mit „Direkt loslegen" in die
// Zeiterfassung. Jetzt ist der Hauptknopf ein ECHTER Link auf /berichtsheft/:
//  1. Nur ein <a href="/berichtsheft/"> schreibt i18n-build (localizeLinks) auf
//     /en/berichtsheft/ um. Ein onclick mit location.href bliebe auf Englisch beim
//     deutschen Heft (genau das tat der mobile „Bericht"-Knopf bis 20.12.2026; heute gilt es fuer den Reiter „Heft“).
//  2. viZumHeft misst per sendBeacon (die Seite entlaedt sofort) und setzt
//     pro_intro_seen, damit der Rueckweg aufs Dashboard fuehrt statt ins Intro.
//  3. Die Zeiterfassung bleibt erreichbar (finishIntro).
//
// Seit v10.7.0 ist das Intro eine normale Seite ohne 3D und ohne Rundgang; die Ausgaenge
// und Ereignisnamen sind dieselben geblieben.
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
function seite(lang, o = {}) {
  let html = lies('index.template.html').replace(/<script\b[\s\S]*?<\/script>/gi, '');
  if (lang) html = html.replace(/<html lang="[a-z]+"/, '<html lang="' + lang + '"');
  const vc = new VirtualConsole();   // "Not implemented: navigation/canvas" nicht ausgeben
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' + (o.ort || ''), virtualConsole: vc });
  const w = dom.window;
  if (o.gesehen) w.localStorage.setItem('pro_intro_seen', 'true');
  if (o.heute) w.eval('{ const E = Date; Date = class extends E { constructor(...a) { a.length ? super(...a) : super(' + JSON.stringify(o.heute + 'T09:00:00') + '); } }; }');
  const ereignisse = [];
  w.mwlEvent = (name, props, opts) => ereignisse.push({ name, props: props || {}, opts: opts || null });
  w.matchMedia = () => ({ matches: !!o.ruhig, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  // Navigation unterbinden: der Link soll nur seine Handler zeigen, nicht weg
  w.document.addEventListener('click', (e) => e.preventDefault());
  if (o.einstieg) w.mwlEinstieg = o.einstieg;
  if (o.vorher) o.vorher(w);
  w.eval(lies('components/landing/landing.js'));
  return { w, doc: w.document, ereignisse };
}
const aktionen = (ev) => ev.filter((e) => e.name === 'intro').map((e) => e.props.aktion);
const klick = (w, el, art, knopf) => el.dispatchEvent(new w.MouseEvent(art || 'click', { bubbles: true, cancelable: true, button: knopf || 0 }));

// ── Aufbau (Quelle) ──────────────────────────────────────────────────────────
const S = seite();
const cta = S.doc.querySelector('#viHeroFoot .vi-hero-cta');
const kinder = cta ? [...cta.children] : [];
pruefe(kinder.length === 2, 'Hero hat genau zwei Einstiege (Heft, Zeiten), gefunden ' + kinder.length);
const [heft, zeit] = kinder;
pruefe(heft && heft.tagName === 'A' && heft.getAttribute('href') === '/berichtsheft/', 'Erster Einstieg ist <a href="/berichtsheft/">');
pruefe(heft && heft.classList.contains('vi-btn-main') && zeit && !zeit.classList.contains('vi-btn-main'), 'Berichtsheft traegt die Hauptgewichtung, die Zeiterfassung nicht');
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
const zKnopf = Z.doc.querySelector('#viHeroFoot .vi-link');
klick(Z.w, zKnopf);
pruefe(aktionen(Z.ereignisse).includes('verlassen_zeit'), 'Zeiten erfassen meldet verlassen_zeit');
pruefe(Z.w.localStorage.getItem('pro_intro_seen') === 'true', 'Zeiten erfassen markiert das Intro als gesehen');
const zEnde = [...Z.doc.querySelectorAll('#viEnd button')].find((b) => /Zeiten erfassen/.test(b.textContent));
pruefe(!!zEnde, 'Ende: „Zeiten erfassen" bleibt als Nebenweg');
await new Promise((r) => setTimeout(r, 1000));
pruefe(Z.doc.getElementById('pro-intro').style.display === 'none', 'nach „Zeiten erfassen" ist das Intro weg (finishIntro lief)');

// „Zur App“ oben rechts und Escape: Ausgang ohne Umweg, beide markieren als gesehen
const A = seite();
klick(A.w, A.doc.querySelector('.vi-kopf button'));
pruefe(aktionen(A.ereignisse).includes('verlassen_skip'), '„Zur App“ meldet verlassen_skip');
pruefe(A.w.localStorage.getItem('pro_intro_seen') === 'true', '„Zur App“ markiert das Intro als gesehen');
const X = seite();
X.doc.dispatchEvent(new X.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
pruefe(aktionen(X.ereignisse).join() === 'gestartet,verlassen_escape', 'Escape meldet verlassen_escape');
await new Promise((r) => setTimeout(r, 400));
X.doc.dispatchEvent(new X.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
pruefe(aktionen(X.ereignisse).join() === 'gestartet,verlassen_escape', 'ein zweites Escape bei geschlossenem Intro meldet nichts');

// Wer schon da war oder mit einem Auftrag kommt, sieht die Startseite nicht
const offen = (W) => W.doc.getElementById('pro-intro').style.display === 'block';
pruefe(!offen(seite('de', { gesehen: true })), 'pro_intro_seen: keine Startseite');
for (const ort of ['?import=tabelle', '?cloud=login', '?action=start', '?action=new', '#p2p=abc', '#ordner=zeiten']) {
  pruefe(!offen(seite('de', { ort })), 'mit ' + ort + ' bleibt die Startseite zu');
}
pruefe(offen(seite('de', { ort: '?utm_source=tiktok' })), 'Gegenprobe: fremde Parameter halten sie nicht auf');
// landing.js laeuft async: bis dahin haben die App-Skripte ihre Kennung schon aus der Adresse genommen.
// Massgeblich ist deshalb die Adresse, die das Inline-Skript im Template vorher festhaelt.
for (const [search, hash] of [['?import=tabelle', ''], ['?cloud=login', ''], ['?action=start', ''], ['', '#ordner=zeiten'], ['', '#p2p=abc']]) {
  pruefe(!offen(seite('de', { einstieg: { search, hash } })), 'Kennung ' + search + hash + ' schon entfernt: die Startseite bleibt trotzdem zu');
}
const quelle = lies('index.template.html');
const merkt = quelle.indexOf('<script>window.mwlEinstieg={search:location.search,hash:location.hash};</script>');
pruefe(merkt > 0 && merkt < quelle.indexOf('src="/components/landing/landing.js'), 'das Template haelt die Adresse vor landing.js fest');

// Tastatur und Screenreader: die App unter der Startseite ruht, danach ist sie wieder da
const ruht = (W) => [...W.doc.body.children].filter((x) => x.inert).length;
const app = (W) => W.doc.getElementById('mainContent').closest('body > *');
const R = seite();
pruefe(app(R).inert === true && R.doc.querySelector('.skip-link').inert === true, 'offen: App und Sprunglink sind inert');
pruefe(!R.doc.getElementById('pro-intro').inert, 'offen: die Startseite selbst nicht');
const spaet = R.doc.body.appendChild(R.doc.createElement('div'));
pruefe(!spaet.inert, 'ein spaeter angehaengter Dialog bleibt bedienbar');
klick(R.w, R.doc.querySelector('.vi-kopf button'));
pruefe(ruht(R) === 0, 'nach „Zur App“ ist nichts mehr inert (noch ' + ruht(R) + ')');
await new Promise((r) => setTimeout(r, 400));
pruefe(!offen(R) && R.doc.body.style.overflow === '', 'danach ist sie zu und die Seite scrollt wieder');
const Q = seite();
Q.w.viSchliessen();   // der Weg von p2p-sync.js
pruefe(!offen(Q) && ruht(Q) === 0 && Q.w.localStorage.getItem('pro_intro_seen') === null, 'viSchliessen: zu, App wach, nicht als gesehen markiert');
const V = seite('de', { vorher: (w) => { w.document.getElementById('mainContent').closest('body > *').inert = true; } });
V.w.viSchliessen();
pruefe(app(V).inert === true, 'was schon vorher inert war, bleibt es');
pruefe(/window\.viSchliessen\(\)/.test(lies('components/core/p2p-sync.js')), 'p2p-sync.js schliesst ueber viSchliessen');

// Das Blatt zeigt die laufende Woche; ISO-Woche auch am Jahreswechsel (53 Wochen, KW 1 im Dezember)
for (const [tag, kw, woche] of [
  ['2026-12-30', 'KW 53', '28.12. bis 1.1.'], ['2027-01-03', 'KW 53', '28.12. bis 1.1.'], ['2027-01-04', 'KW 1', '4.1. bis 8.1.'],
  ['2024-12-30', 'KW 1', '30.12. bis 3.1.'], ['2026-03-29', 'KW 13', '23.3. bis 27.3.'], ['2026-10-26', 'KW 44', '26.10. bis 30.10.'],
]) {
  const W = seite('de', { heute: tag }).doc;
  const ist = W.getElementById('viKw').textContent + ', ' + W.getElementById('viWoche').textContent;
  pruefe(ist === kw + ', ' + woche, tag + ' ergibt ' + kw + ', ' + woche + ' (ist ' + ist + ')');
}
pruefe(seite('en', { heute: '2026-12-30' }).doc.getElementById('viWoche').textContent === '28 Dec to 1 Jan', 'EN: Datum auf Englisch');
// Der Schreibtisch: erst Chaos, nach dem Aufraeumen steht die Woche da. jsdom kennt keine Hoehen, scrollTop 1 ist dort das Ende.
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
for (const ruhig of [false, true]) {
  const S = seite('de', { ruhig }), wie = ruhig ? ' (reduzierte Bewegung)' : '';
  const blatt = S.doc.getElementById('viBlatt'), intro = S.doc.getElementById('pro-intro'), fertig = S.doc.getElementById('viFertig');
  await warte(60);
  pruefe(!blatt.classList.contains('gestempelt') && fertig.style.visibility === 'hidden', 'am Anfang ist nichts gestempelt und der zweite Knopf nicht erreichbar' + wie);
  intro.scrollTop = 1; intro.dispatchEvent(new S.w.Event('scroll'));
  await warte(60);
  pruefe(blatt.classList.contains('unterschrieben') && blatt.classList.contains('gestempelt') && fertig.style.visibility === 'visible', 'nach dem Aufraeumen: unterschrieben, gestempelt, Knopf da' + wie);
  pruefe([...blatt.querySelectorAll('.vi-tage tr')].every((tr) => +tr.style.getPropertyValue('--z') === 1), 'alle fuenf Tage sind geschrieben' + wie);
  pruefe(S.doc.getElementById('viHeroFoot').style.visibility === 'hidden', 'der erste Text ist dann weg, auch fuer die Tab-Taste' + wie);
  pruefe(aktionen(S.ereignisse).filter((a) => a === 'aufgeraeumt').length === 1, '„aufgeraeumt" wird genau einmal gemeldet' + wie);
  intro.scrollTop = 0; intro.dispatchEvent(new S.w.Event('scroll'));
  await warte(60);
  pruefe(!blatt.classList.contains('gestempelt'), 'zurueckgescrollt ist wieder Chaos' + wie);
}
{
  const S = seite(), D = [...S.doc.querySelectorAll('.vi-ding')];
  const zahl = (x, n) => { const l = x.split(' ').map(Number); return l.length >= n && l.every(Number.isFinite); };
  pruefe([0, 1, 2, 3, 4].every((n) => D.filter((d) => d.dataset.ziel === String(n) && d.dataset.handy).length === 1), 'zu jedem Tag gehoert genau ein Zettel, auch am Handy');
  pruefe(D.length > 15 && D.every((d) => zahl(d.dataset.da, 3) && (!d.dataset.handy || zahl(d.dataset.handy, 3)) && (/^([0-4]|stapel|weg)$/.test(d.dataset.ziel) || zahl(d.dataset.ziel, 4))), D.length + ' Dinge mit gueltiger Lage und gueltigem Ziel');
  pruefe(/viAufraeumen/.test(S.doc.querySelector('#viHeroFoot .vi-btn-ghost').getAttribute('onclick')) && typeof S.w.viAufraeumen === 'function', '„Aufräumen" ist verdrahtet');
}

// Reiter „Heft“ in der Navigation: ein echter Link, das Ziel folgt der Seitensprache.
function heftReiter(lang) {
  const d = new JSDOM('<!DOCTYPE html><html lang="' + lang + '"><body></body></html>', { url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true });
  const s = d.window.document.createElement('script');
  s.setAttribute('data-app', ''); s.textContent = lies('Assets/js/ordner.js');
  d.window.document.body.prepend(s);
  const el = d.window.document.querySelector('.ord-reiter[data-reiter="heft"]'), r = el && el.tagName + ' ' + el.getAttribute('href');
  d.window.close();
  return r;
}
pruefe(heftReiter('de') === 'A /berichtsheft/', 'Reiter Heft DE -> /berichtsheft/ (ist ' + heftReiter('de') + ')');
pruefe(heftReiter('en') === 'A /en/berichtsheft/', 'Reiter Heft EN -> /en/berichtsheft/ (ist ' + heftReiter('en') + ')');

// ── Englische Ausgabe (nur wenn gebaut: npm run i18n:build) ──────────────────
const EN = path.join(ROOT, 'pages/en/index.html');
if (existsSync(EN)) {
  const en = new JSDOM(readFileSync(EN, 'utf8')).window.document;
  const text = (sel) => { const el = en.querySelector(sel); return el ? el.textContent.replace(/\s+/g, ' ').trim() : null; };
  const href = (sel) => { const el = en.querySelector(sel); return el ? el.getAttribute('href') : null; };
  pruefe(href('#viHeroFoot .vi-btn-main') === '/en/berichtsheft/', 'EN: Hero-Link zeigt auf /en/berichtsheft/ (ist ' + href('#viHeroFoot .vi-btn-main') + ')');
  pruefe(text('#viHeroFoot .vi-btn-main') === 'Write your report book', 'EN: Hero-Link heisst „Write your report book" (ist ' + text('#viHeroFoot .vi-btn-main') + ')');
  pruefe(text('#viHeroFoot .vi-link') === 'I only want to track time', 'EN: Nebenweg heisst „I only want to track time" (ist ' + text('#viHeroFoot .vi-link') + ')');
  pruefe(text('#viHeroFoot .vi-btn-ghost') === 'Tidy up', 'EN: „Aufräumen" heisst „Tidy up" (ist ' + text('#viHeroFoot .vi-btn-ghost') + ')');
  pruefe(href('#viEnd a.vi-cta') === '/en/berichtsheft/', 'EN: Ende-Link zeigt auf /en/berichtsheft/');
  pruefe(text('#viEnd a.vi-cta') === 'Write your report book', 'EN: Ende-Link ist uebersetzt (ist ' + text('#viEnd a.vi-cta') + ')');
  pruefe(href('.setup-card__heft a') === '/en/berichtsheft/', 'EN: Link in der Einrichtung zeigt auf /en/berichtsheft/');
  pruefe(text('.setup-card__heft a') === 'Go to the report book', 'EN: Link in der Einrichtung ist uebersetzt (ist ' + text('.setup-card__heft a') + ')');
} else {
  console.log('(pages/en/index.html fehlt — EN-Teil uebersprungen, vorher npm run i18n:build)');
}

for (const x of [S, M, E, Z, A, X]) x.w.close();
console.log(`intro-einstieg: ${ok} ok, ${fehler} Fehler`);
if (ok === 0) process.exit(1);
process.exit(fehler ? 1 : 0);
