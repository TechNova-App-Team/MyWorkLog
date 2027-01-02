// ═══ BETRIEB-VERTRAG TEST ═══
// Vertrag (/ausbilder/vertrag/), Erklaerseite (/ausbilder/datenschutz/), FAQ auf /ausbilder/ und
// Datenschutzerklaerung sagen dasselbe zu. Aendert sich eine Stelle allein, steht hier Rot.
import fs from 'node:fs';
import { fassung } from './vertrag-fassung.mjs';
let fehler = 0;
const ok = (b, t) => { if (!b) fehler++; console.log(`${b ? '  ok  ' : '  FEHL'}  ${t}`); };
const roh = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const text = (p) => roh(p).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const V = text('pages/ausbilder/vertrag/index.html'), S = text('pages/ausbilder/datenschutz/index.html');
const A = text('pages/ausbilder/index.html'), D = text('pages/DSGVO/index.html');
const vHtml = roh('pages/ausbilder/vertrag/index.html');
ok(V.length > 12000 && S.length > 2500 && A.length > 5000 && D.length > 20000, `gelesen: ${V.length}/${S.length}/${A.length}/${D.length} Zeichen`);

ok(!/Entwurf|Offen,|class="offen"/.test(V + S + vHtml), 'kein Rest aus dem Entwurf');
const ziffern = [...vHtml.matchAll(/<h2 id="avT(\d+)">(\d+)\. /g)].map((m) => m[2]).join();
ok(ziffern === '1,2,3,4,5,6,7,8,9,10,11,12', 'zwoelf Ziffern, durchgezaehlt (der Text verweist auf 4 und 10)');
ok(['Weisung', 'Vertraulichkeit', 'Anlage 2', 'Anlage 3', 'innerhalb von 30 Tagen', 'kontrollieren', 'unverzüglich'].every((w) => V.includes(w)), 'Pflichtinhalte nach Art. 28 Abs. 3 DSGVO vorhanden');

// Gleiche Aussage an jeder Stelle
ok([V, S, D].every((t) => t.includes('Irland')) && !/Supabase Inc/.test(V + S + D), 'Speicherort Irland, nirgends mehr „Supabase Inc.“');
ok([V, D].every((t) => t.includes('Supabase Pte. Ltd.')) && [V, S, D].every((t) => /Singapur/.test(t)), 'Vertragspartner Supabase Pte. Ltd., Singapur');
ok([V, S, D].every((t) => /innerhalb von 30 Tagen/.test(t)), 'Loeschung 30 Tage nach Vertragsende');
ok(/Sicherungskopie der Datenbank gibt es zurzeit nicht/.test(V) && /Sicherungskopie der Datenbank gibt es zurzeit nicht/.test(S), 'fehlende Sicherung steht in Vertrag und Seite (nach einem Wechsel auf Supabase Pro beide aendern)');
ok([V, S].every((t) => /zu einem anderen Betrieb, nimmt er sein Heft mit/.test(t)) && /einen neuen Betrieb, sieht dieser das ganze Heft/.test(D), 'Betriebswechsel an allen drei Stellen');
ok([V, S].every((t) => /KI-Werkzeuge/.test(t) && /keine Wochentexte, Namen oder E-Mail-Adressen/.test(t)), 'KI-Zusage in beiden');
ok([V, S].every((t) => /nicht Ende-zu-Ende-verschlüsselt/.test(t)) && /nicht Ende-zu-Ende-verschlüsselt/.test(D), 'kein Versprechen von Ende-zu-Ende');
ok(/auch angefangene/.test(S) && /auch angefangene/.test(A) && !/die eingereichten Wochen im Bereich/.test(A), 'FAQ verschweigt angefangene Wochen nicht (es geht das ganze Heft hoch)');
ok(!/ohne Vertrag\. /.test(A), 'FAQ sagt nicht mehr „ohne Vertrag“');

// Mitschnitt fest aus: PostHog steht nicht in Anlage 3
ok(/disable_session_recording: true/.test(roh('Assets/js/ph-init.js')), 'Sitzungsaufzeichnung fest abgeschaltet');

// Die angebotene Fassung: aendert sich ein Wort, passt die Pruefsumme nicht mehr, und niemand koennte annehmen
const F = fassung(), js = roh('Assets/js/ausbilder-vertrag.js'), css = roh('Assets/css/ausbilder-vertrag.css');
ok(F.sha256 === F.eingetragen, `Pruefsumme der Fassung ${F.name} stimmt (sonst: neues data-fassung, dann node tools/vertrag-fassung.mjs --setzen)`);
ok(F.text.includes('12. ') && ['Anlage 1', 'Anlage 2', 'Anlage 3', '{{firma}}', '{{anschrift}}', '{{datenschutz}}', '{{email}}'].every((w) => F.text.includes(w)) && !/Unterschrift Betrieb|avAnnahme|<textarea/.test(F.html), 'sie umfasst Parteien, Ziffern und Anlagen, keine Unterschriftszeile');
const [j, mo, t] = F.name.split('-'), monat = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][mo - 1];
ok(css.includes(`Fassung ${+t}. ${monat} ${j}`), 'Fusszeile im Druck nennt dieselbe Fassung');
ok(roh('pages/en/ausbilder/vertrag/index.html').includes(`data-sha256="${F.sha256}"`), 'englische Seite nimmt dieselbe (deutsche) Fassung an');
ok([V, S, D, A].every((x) => /angenommen|nehmen ihn|annimmt/.test(x)) && /Ohne Vertrag nimmt MyWorkLog keine Wochen/.test(V) && /Vorher kommen keine Wochen/.test(S) && /erst danach kommen Wochen/.test(A), 'Annahme vor der ersten Woche steht an allen vier Stellen');
ok(/drei Jahre nach dem Ende des Jahres, in dem der Vertrag endet/.test(D) && /Zoho Mail an die angegebene Adresse/.test(D), 'Datenschutzerklaerung nennt Nachweis, Frist und Mailkopie');

// Solange das Angebot zu ist, kann der Betrieb nichts tun: kein Termin versprechen, und beim Azubi nicht nach dem Betrieb klingen
const cockpit = roh('pages/ausbilder/index.html'), azubi = roh('Assets/js/berichtsheft/bh-b2b-ui.js');
ok(!/In den nächsten Tagen können Sie|In Kürze können Sie/.test(cockpit + js) && [cockpit, js].every((t) => /Unterschrift unseres E-Mail-Anbieters/.test(t)), 'Pause nennt den Grund und keinen Termin');
ok(/v\.offen \? 'betrieb' : 'pause'/.test(azubi) && (azubi.match(/wartet === 'pause'/g) || []).length === 2, 'Azubi sieht in der Pause „Pausiert“ statt „Wartet auf Betrieb“');
ok(/class="stempelfeld"[\s\S]{0,80}<h1>/.test(vHtml) && !/stempelfeld|avLage/.test(F.html), 'Stempelfeld und Bedienspalte gehoeren nicht zur geprueften Fassung');
// Was Codex am 02.01.2027 gefunden hat: lieber kein Blatt als das falsche, und keine Annahme versprechen, die gerade zu ist
ok(/if \(!html\) \{\s*blatt\.hidden = true;/.test(js), 'Angenommener Wortlaut nicht ladbar: kein Blatt statt der heutigen Fassung');
ok(/hint === 'vertrag_schon'/.test(js) && /hint === 'vertrag_zu'/.test(js), 'Beim Absenden: schon angenommen und geschlossen haben eigene Meldungen');
ok(/if \(!f\) return;/.test(js), 'Link zu einem angenommenen Vertrag geht auch ohne Formular');
ok(/fehltVertrag\(neu\) \|\| 'pause'/.test(azubi) && /neu && neu\.aktiv/.test(azubi), 'Azubi: unbekannter Stand bleibt neutral, frisch angenommen wird gleich uebertragen');
ok(!/beim Einrichten online an/.test(cockpit), 'Infoseite verspricht keine sofortige Annahme beim Einrichten');

// „Die Angaben bleiben in Ihrem Browser“ gilt ohne Anmeldung: dann bleibt die Zeile stehen, und es gibt keinen Knopf zum Annehmen
ok(!/<form|fetch\([^)]*(?!maintenance)\bPOST|localStorage\.setItem|sessionStorage/.test(vHtml), 'Vertragsseite selbst speichert und verschickt nichts');
ok(!/localStorage|sessionStorage|fetch\(/.test(js) && /if \(!BHB2B\.angemeldet\(\)\) return;/.test(js) && /Die Angaben bleiben in Ihrem Browser/.test(V), 'ohne Anmeldung und Link endet das Skript, bevor es etwas anfasst');
ok(!/<input/.test(vHtml) && (vHtml.match(/<textarea/g) || []).length === 4, 'vier umbrechende Felder (input schneidet lange Firmennamen im Druck ab)');

// Erreichbar
for (const z of ['/ausbilder/datenschutz/']) ok(roh('pages/ausbilder/index.html').split(z).length > 2 && roh('pages/DSGVO/index.html').includes(z), `${z} von FAQ, Cockpit und Datenschutzerklaerung verlinkt`);
ok(roh('pages/ausbilder/datenschutz/index.html').includes('href="/ausbilder/vertrag/"'), 'Erklaerseite fuehrt zum Vertrag');
const karte = roh('sitemap.xml');
ok(karte.includes('/ausbilder/datenschutz/</loc>') && karte.includes('/en/ausbilder/datenschutz/</loc>') && !karte.includes('/ausbilder/vertrag/'), 'Sitemap: Erklaerseite ja, Vertrag (noindex) nein');

// Englisch vollstaendig
for (const id of ['ausbilder-datenschutz', 'ausbilder-vertrag']) {
  const de = JSON.parse(roh(`tools/i18n/dict/${id}.de.json`)), en = JSON.parse(roh(`tools/i18n/dict/${id}.en-overrides.json`));
  const keys = Object.entries(de).flatMap(([g, o]) => Object.keys(o).map((k) => `${g}.${k}`));
  ok(keys.length > 40 && keys.every((k) => en[k]), `${id}: ${keys.length} Texte uebersetzt`);
}
console.log(fehler ? `\n${fehler} Fehler` : '\nalles gruen');
process.exit(fehler ? 1 : 0);
