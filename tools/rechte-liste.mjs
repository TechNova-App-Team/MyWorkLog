// ═══ RECHTE-LISTE: alle Faelle als Karten ins Markup der Uebersicht ═══
//
// Warum: Die Uebersicht /rechte-checker/ baut ihre Karten per renderScenarios() erst im
// Browser. KI-Crawler (GPTBot, ClaudeBot, PerplexityBot …) fuehren kein JS aus und sahen
// dort null Faelle — gemessen 06.12.2026 mit `Accept: text/markdown`: 0 Links auf 120
// Fallseiten. Die Fallseiten fanden sie nur ueber die Sitemap.
//
// Wie: Die Karten rendert das ECHTE renderScenarios() der Seite in jsdom, mit faelle.js
// (DE) bzw. zusaetzlich faelle.en.js (EN). Keine zweite Kartenvorlage hier, die neben der
// Seite auseinanderlaeuft. Im Browser ersetzt renderScenarios() die Liste beim Laden durch
// genau dasselbe Markup (nur ohne die zusammengezogenen Leerzeichen).
//
// Wann: NUR beim Deploy (CF_PAGES=1) bzw. mit `node tools/rechte-seiten.mjs --liste`.
// Die Quelle pages/rechte-checker/index.html ist Handarbeit und traegt nur die beiden
// Marker — sonst stuenden 120 KB generiertes Markup in jedem Diff dieser Seite, und der
// Hook muesste eine Datei stagen, an der der Autor vielleicht gerade arbeitet.
// rechte-seiten.mjs laeuft in der Kette NACH i18n:build, setzt also auch die EN-Liste
// ins fertige Artefakt pages/en/rechte-checker/index.html (die i18n-Pipeline sieht die
// Liste nie, braucht keine 240 Uebersetzungsschluessel). Die Marker-Kommentare ueberleben
// den i18n-Render und fallen danach bei strip-comments weg.
//
// Gemessen 06.12.2026: Liste 118 KB roh, +9,4 KB brotli auf eine 14-KB-Seite.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const START = '<!-- rc-liste:start -->';
export const ENDE = '<!-- rc-liste:end -->';

export function karten(lang) {
  const html = fs.readFileSync(path.join(ROOT, 'pages/rechte-checker/index.html'), 'utf8');
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://myworklog.de/' + (lang === 'en' ? 'en/' : '') + 'rechte-checker/' });
  const w = dom.window;
  try {
    if (lang === 'en') w.document.documentElement.lang = 'en';
    const fehler = [];
    w.addEventListener('error', (e) => fehler.push(e.message));
    w.eval(fs.readFileSync(path.join(ROOT, 'Assets/js/rechte-checker/faelle.js'), 'utf8'));
    if (lang === 'en') w.eval(fs.readFileSync(path.join(ROOT, 'Assets/js/rechte-checker/faelle.en.js'), 'utf8'));
    const haupt = [...w.document.querySelectorAll('script:not([src])')].find((s) => s.textContent.includes('function renderScenarios'));
    if (!haupt) throw new Error('renderScenarios nicht auf der Seite gefunden');
    // EIN eval: const-Bindungen (SCENARIOS, KEYWORD_MAP) sind in einem zweiten eval nicht sichtbar.
    w.eval(haupt.textContent + (lang === 'en' ? ';RC_EN.apply(SCENARIOS, KEYWORD_MAP);' : '') + ';renderScenarios();');
    if (fehler.length) throw new Error('Seiten-JS warf: ' + fehler.join(' | '));
    const grid = w.document.getElementById('scenariosGrid');
    const anzahl = grid.querySelectorAll('article.scenario-card').length;
    if (anzahl < 50) throw new Error('nur ' + anzahl + ' Karten gerendert');
    return grid.innerHTML.replace(/>\s+</g, '><').trim();
  } finally {
    w.close();
  }
}

export function einsetzen(html, lang) {
  const a = html.indexOf(START);
  const b = html.indexOf(ENDE);
  if (a < 0 || b < a) throw new Error('Marker ' + START + ' … ' + ENDE + ' fehlen in der Uebersicht (' + lang + ')');
  return html.slice(0, a + START.length) + karten(lang) + html.slice(b);
}
