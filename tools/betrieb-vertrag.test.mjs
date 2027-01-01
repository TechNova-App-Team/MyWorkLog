// ═══ BETRIEB-VERTRAG TEST ═══
// Vertrag (/ausbilder/vertrag/), Erklaerseite (/ausbilder/datenschutz/), FAQ auf /ausbilder/ und
// Datenschutzerklaerung sagen dasselbe zu. Aendert sich eine Stelle allein, steht hier Rot.
import fs from 'node:fs';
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

// „Die Angaben bleiben in Ihrem Browser“
ok(!/<form|fetch\([^)]*(?!maintenance)\bPOST|localStorage\.setItem|sessionStorage/.test(vHtml), 'Vertragsseite speichert und verschickt nichts');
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
