// Prueft den Rechte-Checker: Daten, Fallseiten, Sitemap, Kategorien.
//
//   node tools/rechte-checker.test.mjs
//
// Festgehalten wird, was bis v8.6.3 falsch war oder beim Ausbau schiefgehen kann:
//  - Zwei verschiedene Mindestverguetungen auf einer Seite ("ca. 695 €" und
//    "ca. 700 €+"), richtig waren 724 € (Beginn 2026). Ein Rechtswert, der jaehrlich
//    wechselt, steht deshalb hier fest — der Test wird rot, wenn ihn jemand
//    zurueckdreht, und erinnert mit RC_STAND daran, jaehrlich nachzusehen.
//  - Ueberstunden standen unter "§ 17 Abs. 3 BBiG" (seit 2020 Abs. 7).
//  - "Berufskrankheit BK Nr. 2113" fuer Burnout (2113 ist eine Nervenschaedigung
//    an der Hand) und ein nicht belegbares BAG-Aktenzeichen.
//  - **fett** stand als Sternchen im Detailfenster.
//  - Jeder Fall braucht Englisch, sonst steht auf /en/ ein deutscher Fall.
import fs from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';

let ok = 0, fehl = 0;
const t = (bed, name, detail) => {
  if (bed) { ok++; console.log('  ok    ' + name); }
  else { fehl++; console.log('  FEHL  ' + name + (detail ? '\n        ' + detail : '')); }
};
const gruppe = (g) => console.log('\n▶ ' + g);

const c = { window: {} };
vm.createContext(c);
vm.runInContext(fs.readFileSync('Assets/js/rechte-checker/faelle.js', 'utf8'), c);
vm.runInContext(fs.readFileSync('Assets/js/rechte-checker/faelle.en.js', 'utf8'), c);
const F = c.window.RC_FAELLE, EN = c.window.RC_EN.scenarios, KW = c.window.RC_STICHWORTE, KWEN = c.window.RC_EN.keywords;
const ids = new Set(F.map((s) => s.id));
const KATS = ['arbeitszeit', 'taetigkeit', 'urlaub', 'schule', 'pruefung', 'geld', 'gesundheit', 'kuendigung', 'mobbing', 'sicherheit', 'ausbildung', 'mitbestimmung', 'privat'];

// ── 1. Daten ────────────────────────────────────────────────────────────────
gruppe('Daten');
t(F.length >= 100, 'mindestens 100 Fälle (Gegenprobe: Daten geladen)', F.length);
t(ids.size === F.length, 'jede id einmal');
t(F.every((s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.id)), 'ids taugen als URL-Segment');
t(F.every((s) => KATS.includes(s.cat)), 'jede Kategorie bekannt', F.filter((s) => !KATS.includes(s.cat)).map((s) => s.id).join(','));
t(KATS.every((k) => F.some((s) => s.cat === k)), 'jede Kategorie hat Fälle');
t(F.every((s) => ['ja', 'nein', 'jein'].includes(s.verdict) && [1, 2, 3].includes(s.severity)), 'Urteil und Schwere gültig');
const pflicht = ['title', 'desc', 'law', 'verdictShort', 'verdictDetail'];
t(F.every((s) => pflicht.every((k) => typeof s[k] === 'string' && s[k].trim())), 'Pflichtfelder DE gefüllt');
t(F.every((s) => s.laws?.length && s.tips?.length), 'jeder Fall hat Paragraphen und Tipps');
const ohneEn = F.filter((s) => !EN[s.id]).map((s) => s.id);
t(ohneEn.length === 0, 'jeder Fall hat Englisch', ohneEn.join(','));
const enLuecke = F.filter((s) => EN[s.id] && (['title', 'desc', 'verdictShort', 'verdictDetail'].some((k) => !EN[s.id][k]) ||
  (EN[s.id].laws || []).length !== s.laws.length || (EN[s.id].tips || []).length !== s.tips.length || !!EN[s.id].email !== !!s.email));
t(enLuecke.length === 0, 'Englisch vollständig (gleich viele Paragraphen, Tipps, E-Mail)', enLuecke.map((s) => s.id).join(','));
t(Object.keys(EN).every((id) => ids.has(id)), 'kein englischer Fall ohne deutschen');
const fettKaputt = F.filter((s) => (s.verdictDetail.match(/\*\*/g) || []).length % 2 || ((EN[s.id]?.verdictDetail || '').match(/\*\*/g) || []).length % 2);
t(fettKaputt.length === 0, '**fett** immer paarig', fettKaputt.map((s) => s.id).join(','));
const totDe = Object.entries(KW).flatMap(([w, l]) => l.filter((i) => !ids.has(i)).map((i) => w + '→' + i));
const totEn = Object.entries(KWEN).flatMap(([w, l]) => l.filter((i) => !ids.has(i)).map((i) => w + '→' + i));
t(totDe.length + totEn.length === 0, 'Stichworte zeigen nur auf vorhandene Fälle', [...totDe, ...totEn].slice(0, 5).join(', '));
t(Object.keys(KW).length > 300 && Object.keys(KWEN).length > 300, 'Gegenprobe: es gibt überhaupt Stichworte');
const ohneStich = F.filter((s) => !Object.values(KW).some((l) => l.includes(s.id))).map((s) => s.id);
t(ohneStich.length === 0, 'jeder Fall ist über ein Stichwort auffindbar', ohneStich.join(','));
t(/^\d{4}-\d{2}-\d{2}$/.test(c.window.RC_STAND || ''), 'Rechtsstand gesetzt');

// ── 2. Rechtswerte (zurückgedrehte Fehler) ───────────────────────────────────
gruppe('Rechtswerte');
const alles = JSON.stringify(F) + JSON.stringify(EN);
const fall = (id) => F.find((s) => s.id === id);
t(fall('mindestausbildungsverguetung').verdictDetail.includes('724') && fall('verguetung-niedrig').verdictDetail.includes('724'),
  'Mindestvergütung Beginn 2026: 724 € in beiden Fällen');
t(fall('mindestausbildungsverguetung').verdictDetail.includes('764'), 'Beginn 2027 (764 €) genannt');
t(!/695 €|ca\. 700/.test(alles), 'keine alten Schätzwerte (695 € / ca. 700 €)');
t(!/BK Nr\. 2113|9 AZR 76\/18|15\.000 €|€15,000/.test(alles), 'keine falschen Fundstellen oder Bußgeldbeträge');
const abs3 = F.filter((s) => JSON.stringify(s).includes('17 Abs. 3 BBiG') && /berstunde|Mehrarbeit|hinausgehende/.test(JSON.stringify(s.laws.filter((l) => l.title.includes('17 Abs. 3')))));
t(abs3.length === 0, 'Mehrarbeit steht unter § 17 Abs. 7, nicht Abs. 3', abs3.map((s) => s.id).join(','));
t(fall('nach-schule-betrieb').verdict === 'nein' && /alle/.test(fall('nach-schule-betrieb').verdictDetail), 'langer Schultag gilt seit 2020 für alle Azubis');
t(fall('fahrtkosten-arbeit').verdictDetail.includes('38 Cent'), 'Entfernungspauschale 38 ct (seit 2026)');

// ── 3. Fallseiten + Sitemap ─────────────────────────────────────────────────
gruppe('Fallseiten');
let check = '';
try { check = execFileSync(process.execPath, ['tools/rechte-seiten.mjs', '--check'], { encoding: 'utf8' }); }
catch (e) { check = 'FEHLER ' + (e.stderr || e.stdout); }
t(check.includes('✓'), 'tools/rechte-seiten.mjs --check: Seiten, Sitemap, Kennzahlen aktuell', check.trim().slice(0, 300));
const sitemap = fs.readFileSync('sitemap.xml', 'utf8');
const fehltSm = F.filter((s) => !sitemap.includes(`<loc>https://myworklog.de/rechte-checker/${s.id}/</loc>`) || !sitemap.includes(`<loc>https://myworklog.de/en/rechte-checker/${s.id}/</loc>`));
t(fehltSm.length === 0, 'jede Fallseite DE + EN in der Sitemap', fehltSm.map((s) => s.id).join(','));
t(!sitemap.includes('/vertrags-manager/'), 'Vertrags-Manager nicht mehr in der Sitemap');
let geprueft = 0; const seitenFehler = [];
for (const s of F) {
  const html = fs.readFileSync(`pages/rechte-checker/${s.id}/index.html`, 'utf8');
  const doc = new JSDOM(html).window.document;
  const f = (m) => seitenFehler.push(s.id + ': ' + m);
  if (doc.querySelectorAll('h1').length !== 1) f('h1');
  if (doc.querySelector('link[rel=canonical]')?.href !== `https://myworklog.de/rechte-checker/${s.id}/`) f('canonical');
  if (doc.querySelectorAll('link[rel=alternate][hreflang]').length !== 3) f('hreflang');
  for (const ld of doc.querySelectorAll('script[type="application/ld+json"]')) {
    if (!ld.getAttribute('data-ld-id')) f('ld ohne data-ld-id');
    try { JSON.parse(ld.textContent); } catch (e) { f('JSON-LD kaputt'); }
  }
  if (html.includes('**')) f('Sternchen im Text');
  if (!doc.getElementById('page-footer')) f('kein Footer');
  if (!/tg_pro_data/.test(html)) f('kein Theme-Sync');
  const desc = doc.querySelector('meta[name=description]')?.content || '';
  if (desc.length < 80 || desc.length > 160) f('description ' + desc.length);
  geprueft++;
}
t(geprueft === F.length && seitenFehler.length === 0, `${geprueft} Fallseiten: h1, canonical, hreflang, JSON-LD, Footer, Theme-Sync, Beschreibung`, seitenFehler.slice(0, 6).join(' | '));

// ── 4. Hauptseite: Kategorien in Markup, Beschriftung und Symbolen ───────────
gruppe('Hauptseite');
const haupt = fs.readFileSync('pages/rechte-checker/index.html', 'utf8');
const pills = [...haupt.matchAll(/data-cat="([a-z]+)"/g)].map((m) => m[1]).filter((k) => k !== 'all');
t(pills.length > 0, 'Gegenprobe: Filterknöpfe gefunden');
t(KATS.every((k) => pills.includes(k)) && pills.every((k) => KATS.includes(k)), 'jede Kategorie hat genau einen Filterknopf', pills.join(','));
const labelDe = haupt.match(/const map = \{([^}]+)\}/)?.[1] || '', labelEn = haupt.match(/const en = \{([^}]+)\}/)?.[1] || '';
t(KATS.every((k) => labelDe.includes(k + ':') && labelEn.includes(k + ':')), 'jede Kategorie hat DE- und EN-Beschriftung');
const icons = haupt.match(/const CAT_ICONS = \{([\s\S]*?)\};/)?.[1] || '';
t(KATS.every((k) => new RegExp('\\b' + k + ':').test(icons)), 'jede Kategorie hat ein Symbol');
t(haupt.includes(`id="statTotal">${F.length}<`), 'Fallzahl steht im Markup (ohne JS lesbar)');
// Seit 13.11.2026 kein Detailfenster mehr: jede Karte führt auf ihre Fallseite (dort rendert fett())
t(!haupt.includes('detailOverlay') && !haupt.includes('function openDetail'), 'Übersicht hat kein doppeltes Detailfenster mehr');
t(fs.readFileSync('tools/rechte-seiten.mjs', 'utf8').includes('fett(d.verdictDetail)'), 'Fallseiten rendern **fett** als <strong>');
t(haupt.includes('OFT_GESUCHT') && haupt.includes('id="rcOftListe"'), 'Übersicht zeigt die meistgesuchten Fälle');
t(haupt.includes('fallUrl(s.id)'), 'Karten verlinken auf die Fallseite');

// ── 5. Fallseiten: Weg in die App passt zum Thema (gemessen 28.10.2026: Einstiege ≈ Ausstiege) ──
gruppe('Weg in die App');
const ZIEL = { schatten: '/schatten-berichtsheft/', zeit: '/', heft: '/berichtsheft/' };
const wege = F.map((s) => {
  const html = fs.readFileSync(`pages/rechte-checker/${s.id}/index.html`, 'utf8');
  const weg = html.match(/class="fall-werbung rf-weiter" data-weg="([a-z]+)"/)?.[1];
  const knopf = html.match(/class="rf-knopf" href="([^"]+)" data-ziel="([a-z]+)"/);
  return { id: s.id, cat: s.cat, weg, ok: !!weg && !!knopf && knopf[1] === ZIEL[weg] && knopf[2] === weg && html.includes("aktion: 'weiter_klick'") };
});
t(wege.length === F.length && wege.length > 0, 'Gegenprobe: jede Fallseite gelesen');
const wegKaputt = wege.filter((w) => !w.ok).map((w) => w.id);
t(wegKaputt.length === 0, 'jede Fallseite hat Kasten, Knopf aufs passende Ziel und Klick-Messung', wegKaputt.join(','));
t(wege.filter((w) => w.cat === 'kuendigung' || w.cat === 'mobbing').every((w) => w.weg === 'schatten'), 'Kündigung/Mobbing führen ins Schatten-Berichtsheft');

// Fallseite seit 13.11.2026: H1 = Suchfrage, Chef-Zitat als Sprechblase, Berichtsheft überall verlinkt
{
  const seiten = F.map((s) => ({ s, html: fs.readFileSync(`pages/rechte-checker/${s.id}/index.html`, 'utf8') }));
  const h1Zitat = seiten.filter(({ html }) => /<h1[^>]*>&quot;/.test(html)).map(({ s }) => s.id);
  t(h1Zitat.length === 0, 'kein H1 ist mehr das Chef-Zitat', h1Zitat.join(','));
  t(seiten.every(({ html }) => /<h1 class="rf-frage">/.test(html)), 'Gegenprobe: jede Seite hat das neue H1');
  t(seiten.every(({ html }) => html.includes('class="rf-spruch"') && html.includes('data-ld-id="artikel"')), 'Sprechblase und Artikel-Daten auf jeder Seite');
  t(seiten.every(({ html }) => html.includes('data-ziel="heft"')), 'jede Fallseite verlinkt das Berichtsheft');
}
// ── 6. Google-Titel (RC_SEO): Search Console 10/2026, CTR 0,8 % bei Position 6,8 ──
gruppe('Google-Titel');
const SEO = c.window.RC_SEO || {}, SEOEN = c.window.RC_EN.seo || {};
const seoIds = Object.keys(SEO);
t(seoIds.length > 0, 'Gegenprobe: RC_SEO hat Einträge');
t(seoIds.every((id) => ids.has(id) && SEOEN[id]) && Object.keys(SEOEN).every((id) => SEO[id]), 'jeder Google-Titel gehört zu einem Fall und hat DE + EN');
const zuLang = [...seoIds.map((id) => SEO[id]), ...seoIds.map((id) => SEOEN[id] || '')].filter((x) => x.length > 62);
t(zuLang.length === 0, 'kein Google-Titel über 62 Zeichen', zuLang.join(' / '));
const seoSeite = seoIds.filter((id) => {
  const html = fs.readFileSync(`pages/rechte-checker/${id}/index.html`, 'utf8');
  return !html.includes('<title>' + SEO[id].replace(/&/g, '&amp;')) || !html.includes('"name": "' + SEO[id] + '"');
});
t(seoSeite.length === 0, 'Fallseiten tragen den Google-Titel in <title> und FAQ-Frage', seoSeite.join(','));
const enAbm = fs.readFileSync('tools/rechte-seiten.mjs', 'utf8');
t(enAbm.includes("'Open the shadow training log'"), 'EN-Kasten hat eigene Beschriftung');

// ── 7. Verwandte Fälle (seit 12/2026: je Fall 4 Nachbarn, auch quer über Kategorien) ──
gruppe('Verwandte Fälle');
{
  const verwandtVon = (html) => [...html.matchAll(/<a href="([^"]+)" data-urteil="[a-z]+" data-verwandt="([a-z0-9-]+)"/g)].map((m) => ({ href: m[1], id: m[2] }));
  const kat = Object.fromEntries(F.map((s) => [s.id, s.cat]));
  const de = F.map((s) => ({ s, v: verwandtVon(fs.readFileSync(`pages/rechte-checker/${s.id}/index.html`, 'utf8')) }));
  const alleLinks = de.flatMap((x) => x.v);
  t(alleLinks.length >= F.length * 3, 'Gegenprobe: verwandte Links überhaupt gefunden', alleLinks.length);
  const zuWenig = de.filter((x) => x.v.length < 3).map((x) => x.s.id + ':' + x.v.length);
  t(zuWenig.length === 0, 'jede Fallseite hat mindestens 3 verwandte Fälle', zuWenig.join(','));
  const tot = de.flatMap((x) => x.v.filter((l) => !ids.has(l.id) || !fs.existsSync(`pages/rechte-checker/${l.id}/index.html`) || l.href !== `/rechte-checker/${l.id}/`).map((l) => x.s.id + '→' + l.href));
  t(tot.length === 0, 'jedes Ziel existiert und der Link zeigt auf /rechte-checker/<id>/', tot.slice(0, 5).join(', '));
  const selbst = de.filter((x) => x.v.some((l) => l.id === x.s.id)).map((x) => x.s.id);
  t(selbst.length === 0, 'kein Fall verlinkt sich selbst', selbst.join(','));
  const doppelt = de.filter((x) => new Set(x.v.map((l) => l.id)).size !== x.v.length).map((x) => x.s.id);
  t(doppelt.length === 0, 'kein verwandter Fall doppelt', doppelt.join(','));
  const quer = de.filter((x) => x.v.some((l) => kat[l.id] !== x.s.cat)).length;
  t(quer >= F.length / 3, 'mindestens ein Drittel der Seiten verlinkt über die eigene Kategorie hinaus', quer + ' von ' + F.length);
  for (const [cat, hub] of [['kuendigung', 'kuendigungsschutz-azubi'], ['ausbildung', 'rechte-pflichten-ausbildung']]) {
    const thema = de.filter((x) => x.s.cat === cat && x.s.id !== hub);
    const ohne = thema.filter((x) => !x.v.some((l) => l.id === hub)).map((x) => x.s.id);
    t(thema.length > 0 && ohne.length === 0, `Übersicht ${hub} ist von allen ${thema.length} Nachbarn verlinkt`, ohne.join(','));
  }
  // Kategorie-Liste unten wiederholt die verwandten nicht
  const wiederholt = de.filter(({ s, v }) => {
    const mehr = (fs.readFileSync(`pages/rechte-checker/${s.id}/index.html`, 'utf8').match(/<section class="rf-mehr"[\s\S]*?<\/section>/) || [''])[0];
    return v.some((l) => mehr.includes(`/rechte-checker/${l.id}/"`));
  }).map(({ s }) => s.id);
  t(wiederholt.length === 0, '„Weitere Fälle“ wiederholt keinen verwandten Fall', wiederholt.join(','));

  // Eingehende Links: kein Fall hängt nur an der Sitemap (vor 12/2026: 10 von 116 ohne Link)
  const eingehend = {};
  for (const x of de) for (const l of x.v) eingehend[l.id] = (eingehend[l.id] || 0) + 1;
  const waisen = F.filter((s) => !eingehend[s.id]).map((s) => s.id);
  t(waisen.length === 0, 'jeder Fall wird von mindestens einem anderen Fall verlinkt', waisen.join(','));
  // Querverweise brauchen einen echten Grund (Daten aus rechte-seiten.mjs --verwandt-json)
  const rj = JSON.parse(execFileSync('node', ['tools/rechte-seiten.mjs', '--verwandt-json'], { encoding: 'utf8', maxBuffer: 1 << 24 }));
  const alleQuer = de.flatMap((x) => x.v.filter((l) => kat[l.id] !== x.s.cat).map((l) => ({ von: x.s.id, nach: l.id })));
  t(alleQuer.length > 0, 'Gegenprobe: es gibt überhaupt Querverweise zu prüfen', alleQuer.length);
  const ohneGrund = alleQuer.filter(({ von, nach }) => {
    const g = rj.grund[von] && rj.grund[von][nach];
    return !g || !g.echt || !(g.genau.length || g.woerter.length >= 2 || (g.grob.length && g.woerter.length >= 1));
  }).map((q) => q.von + '→' + q.nach);
  t(ohneGrund.length === 0, 'jeder Querverweis über die Kategorie hinaus teilt eine Vorschrift mit Absatz oder mindestens zwei Themenwörter', ohneGrund.join(', '));
  t(JSON.stringify(Object.keys(rj.wahl).map((k) => rj.wahl[k])) === JSON.stringify(F.map((s) => de.find((x) => x.s.id === s.id).v.map((l) => l.id))), 'Seiten zeigen genau die berechneten Verwandten');
  const bekannteSchlechte = [['mobbing', 'keine-zeiterfassung'], ['handyverbot', 'ueberstunden']];
  t(bekannteSchlechte.every(([v, n]) => !rj.wahl[v].includes(n)), 'bekannte Fehlgriffe (Mobbing→Zeiterfassung, Handyverbot→Überstunden) bleiben draußen');

  // EN: pages/en ist gitignored und wird in CI nicht gebaut (tests.yml fährt rechte-seiten.mjs nicht).
  // Nach den FALLSEITEN fragen, nicht nach dem Ordner: den legt i18n:build für die Übersicht an, und
  // der Test starb in CI vom 12.12. bis 19.12.2026 bei jedem Push an der ersten fehlenden Fallseite.
  if (process.env.CI && F.some((s) => !fs.existsSync(`pages/en/rechte-checker/${s.id}/index.html`))) console.log('  skip  EN-Fallseiten (in CI nicht gebaut)');
  else {
    const en = F.map((s) => ({ s, html: fs.readFileSync(`pages/en/rechte-checker/${s.id}/index.html`, 'utf8') }));
    const enV = en.map(({ s, html }) => ({ s, v: verwandtVon(html) }));
    t(enV.every((x) => x.v.length >= 3), 'EN: jede Fallseite hat mindestens 3 verwandte Fälle');
    const raus = enV.flatMap((x) => x.v.filter((l) => l.href !== `/en/rechte-checker/${l.id}/`).map((l) => x.s.id + '→' + l.href));
    t(raus.length === 0 && enV.some((x) => x.v.length), 'EN: verwandte Links bleiben in /en/', raus.slice(0, 5).join(', '));
    t(en.every(({ html }) => html.includes('>Related cases</h2>') && !html.includes('Verwandte Fälle')), 'EN: Überschrift englisch');
  }
}

// ── 8. Brief zum Ausfüllen (Assets/js/rechte-checker/brief.js) ──────────────
gruppe('Brief zum Ausfüllen');
{
  const briefQuelle = fs.readFileSync('Assets/js/rechte-checker/brief.js', 'utf8');
  const bc = { window: {} };
  vm.createContext(bc);
  vm.runInContext(briefQuelle, bc);
  const B = bc.window.RcBrief;
  t(!!B && typeof B.zerlege === 'function', 'Gegenprobe: brief.js geladen');
  const mitMail = F.filter((s) => s.email);
  t(mitMail.length >= 80, 'Gegenprobe: es gibt Vorlagen', mitMail.length);
  let felderGesamt = 0, absaetzeGesamt = 0; const ohneFeld = [], rest = [], nichtOffen = [];
  for (const s of mitMail) {
    for (const [sprache, e] of [['de', s.email], ['en', EN[s.id].email]]) {
      const m = B.zerlege(e.subject, e.body);
      felderGesamt += m.felder.length; absaetzeGesamt += m.absaetze.length;
      if (!m.felder.length) ohneFeld.push(sprache + ':' + s.id);
      const alleWerte = Object.fromEntries(m.felder.map((f) => [f.key, 'X']));
      const alleAn = Object.fromEntries(m.absaetze.map((a) => [a.key, true]));
      const voll = B.fuelle(m, alleWerte, alleAn);
      if (/[[\]]/.test(voll.betreff + voll.text) || voll.offen) rest.push(sprache + ':' + s.id);
      if (!B.fuelle(m, {}, alleAn).offen) nichtOffen.push(sprache + ':' + s.id);
    }
  }
  t(felderGesamt > mitMail.length * 2 && absaetzeGesamt > 0, 'Gegenprobe: Platzhalter und bedingte Absätze gefunden', felderGesamt + ' Felder, ' + absaetzeGesamt + ' Absätze');
  t(ohneFeld.length === 0, 'jede Vorlage (DE + EN) hat mindestens ein Feld', ohneFeld.join(','));
  t(rest.length === 0, 'alles ausgefüllt → keine eckige Klammer bleibt stehen', rest.slice(0, 5).join(','));
  t(nichtOffen.length === 0, 'Gegenprobe: leer gelassen → Lücken bleiben sichtbar', nichtOffen.slice(0, 5).join(','));
  // Das Aufräumen nach abgewählten Absätzen darf eine Vorlage ohne Absätze nicht verändern
  const ohneAbs = mitMail.filter((s) => !B.zerlege(s.email.subject, s.email.body).absaetze.length);
  const veraendert = ohneAbs.filter((s) => { const mm = B.zerlege(s.email.subject, s.email.body); return B.fuelle(mm, {}, {}).text !== s.email.body.trim(); }).map((s) => s.id);
  t(ohneAbs.length > 50 && veraendert.length === 0, `leere Vorlage ohne Absätze = Originaltext (${ohneAbs.length} Vorlagen)`, veraendert.join(','));

  const m = (id, lang = 'de') => { const e = lang === 'de' ? fall(id).email : EN[id].email; return B.zerlege(e.subject, e.body); };
  const nacht = m('nachtarbeit');
  t(nacht.absaetze.length === 2 && nacht.absaetze.every((a) => !a.an) && nacht.absaetze.map((a) => a.label).join('|') === 'Falls minderjährig|Falls volljährig',
    '„[Falls minderjährig: ]“ wird ein Häkchen, standardmäßig aus', nacht.absaetze.map((a) => a.label).join('|'));
  t(B.fuelle(nacht, {}, { a0: true, a1: false }).text.includes('§ 14 JArbSchG') && !B.fuelle(nacht, {}, {}).text.includes('§ 14 JArbSchG'), 'Häkchen schaltet den Absatz wirklich ein und aus');
  t(m('nachtarbeit', 'en').absaetze.length === 2, 'EN: dieselben bedingten Absätze');
  t(m('abmahnung').felder.some((f) => f.roh.startsWith('Hier den Sachverhalt') && f.mehrzeilig), 'Schilderung ist ein (mehrzeiliges) Feld, kein Absatz');
  t(m('diskriminierung').felder.some((f) => f.roh.startsWith('Merkmal:')), '„[Merkmal: … / etc.]“ bleibt ein Feld');
  t(m('verguetung-niedrig').absaetze.some((a) => a.label.startsWith('und ob ggf.') && a.an), '„[und ob ggf. …]“ wird ein Absatz, standardmäßig an');
  const arzt = m('arzttermin');
  t(arzt.felder.filter((f) => f.roh === 'Datum').length === 1 && B.fuelle(arzt, { Datum: '3. März' }, {}).betreff.includes('3. März'), '[Datum] in Betreff und Text ist ein Feld');
  t(arzt.felder.filter((f) => f.roh === 'Uhrzeit').length === 2, '„von [Uhrzeit] bis [Uhrzeit]“ sind zwei Felder');
  t(m('mobbing').felder.filter((f) => f.roh === 'Beschreibung').length === 3, 'Aufzählung: drei Vorfälle = drei Felder');
  t(m('sexuelle-belaestigung').felder.some((f) => f.label === 'Ort'), '„- Ort: [...]“ bekommt die Beschriftung „Ort“');
  const ohneMat = B.fuelle(m('arbeitsmaterial'), {}, {}).text;
  t(!ohneMat.includes(',.') && !ohneMat.includes(' .') && ohneMat.includes('bereitzustellen.'),'abgewählter Absatz hinterlässt keine Satzzeichen-Reste');
  const mt = B.mailto('Betreff ä & ?', 'Zeile 1\nZeile 2');
  t(mt.startsWith('mailto:?subject=') && !/[\s&]$/.test(mt) && decodeURIComponent(mt.split('&body=')[1]) === 'Zeile 1\nZeile 2' && mt.split('&').length === 2, 'mailto: Betreff und Text sauber kodiert');
  t(JSON.stringify(Object.keys(B.TEXT.de)) === JSON.stringify(Object.keys(B.TEXT.en)), 'Beschriftungen DE und EN vollständig');

  // Nichts verlässt den Browser: kein Speicher, kein Netz (Kommentare vorher weg, der Kopf erklärt genau das)
  const code = briefQuelle.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  t(!/localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest|sendBeacon/.test(code), 'brief.js speichert und sendet nichts');
  t(code.includes("mwlEvent('rechte_brief'") && code.includes("typeof mwlEvent === 'function'"), 'Gegenprobe: Messung nur über mwlEvent, geschützt');
  t(/window\.mwlEvent\s*=/.test(fs.readFileSync('Assets/js/ph-init.js', 'utf8')), 'mwlEvent gibt es auf den Standalone-Seiten wirklich');
  const ohneSkript = mitMail.filter((s) => {
    const html = fs.readFileSync(`pages/rechte-checker/${s.id}/index.html`, 'utf8');
    return !html.includes('src="/Assets/js/rechte-checker/brief.js') || !/<details class="fall-mail" data-betreff="[^"]+">/.test(html) || !html.includes('class="email-text">');
  }).map((s) => s.id);
  t(ohneSkript.length === 0, 'jede Seite mit Vorlage lädt brief.js und trägt die Vorlage als Text (ohne JS lesbar)', ohneSkript.join(','));
  const ohneMailSkript = F.filter((s) => !s.email && fs.readFileSync(`pages/rechte-checker/${s.id}/index.html`, 'utf8').includes('brief.js')).map((s) => s.id);
  t(ohneMailSkript.length === 0, 'Seiten ohne Vorlage laden brief.js nicht', ohneMailSkript.join(','));
}

// ── 9. Fallliste ohne JS (seit 06.12.2026: KI-Crawler sahen auf der Übersicht 0 Fälle) ──
gruppe('Fallliste ohne JS');
{
  const { karten, einsetzen, START, ENDE } = await import('./rechte-liste.mjs');
  const quelle = fs.readFileSync('pages/rechte-checker/index.html', 'utf8');
  t(quelle.split(START).length === 2 && quelle.split(ENDE).length === 2, 'Übersicht trägt die Marker genau einmal');
  t(quelle.includes(START + ENDE), 'Quelle bleibt leer zwischen den Markern (Liste kommt erst beim Deploy)');
  const textVon = (html) => new JSDOM('<div>' + html + '</div>').window.document;
  for (const lang of ['de', 'en']) {
    const doc = textVon(karten(lang));
    const links = [...doc.querySelectorAll('article.scenario-card a.scenario-link')];
    t(links.length > 0, lang + ': Gegenprobe, Karten gerendert');
    const pre = lang === 'en' ? '/en' : '';
    const fehlt = F.filter((s) => !links.some((a) => a.getAttribute('href') === pre + '/rechte-checker/' + s.id + '/'));
    t(links.length === F.length && fehlt.length === 0, lang + ': jede der ' + F.length + ' Fallseiten verlinkt', fehlt.map((s) => s.id).slice(0, 8).join(','));
    const titel = new Map(links.map((a) => [a.getAttribute('href').split('/').slice(-2)[0], a.textContent]));
    // Die Oberflaeche zeigt gerade Anfuehrungszeichen im Titel typografisch.
    const zitat = (x) => x.replace(/"([^"]*)"/g, lang === 'en' ? '“$1”' : '„$1“');
    const falscheSprache = F.filter((s) => titel.get(s.id) !== zitat(lang === 'en' ? EN[s.id].title : s.title)).map((s) => s.id);
    t(falscheSprache.length === 0, lang + ': Titel aus den Daten der Sprache', falscheSprache.slice(0, 8).join(','));
  }
  const einmal = einsetzen(quelle, 'de');
  t(einmal.length > quelle.length + 50000 && einsetzen(einmal, 'de') === einmal, 'Einsetzen füllt zwischen den Markern und ist wiederholbar');
  t(fs.readFileSync('tools/rechte-seiten.mjs', 'utf8').includes("process.env.CF_PAGES === '1'"), 'rechte-seiten setzt die Liste beim Deploy ein (CF_PAGES)');
}

console.log(`\nRechte-Checker: ${ok} ok, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);
