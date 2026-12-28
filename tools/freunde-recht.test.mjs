// „Freunde einladen“: AGB Ziffer 13 und der DSGVO-Abschnitt sind Zusagen. Jede Zahl darin wird hier gegen
// die Datenbank-Funktionen gehalten. Die SQL-Datei ist gitignored: in CI entfaellt dieser Teil, der Rest laeuft.
//   node tools/freunde-recht.test.mjs
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const WURZEL = join(dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => readFileSync(join(WURZEL, p), 'utf8').split('\r\n').join('\n');
let gut = 0, fehl = 0;
const ok = (b, n) => { if (b) gut++; else { fehl++; console.log('  FEHLER ' + n); } };
const ab = (text, marke, ende) => { const i = text.indexOf(marke); return i < 0 ? '' : text.slice(i, text.indexOf(ende, i)); };

const agb = ab(lies('pages/agb/index.html'), 'id="freunde"', '\n    </div>');
const dsgvo = lies('pages/DSGVO/index.html');
const dsText = [...dsgvo.matchAll(/id="dsFreunde[A-Za-z0-9]+">([^<]+)</g)].map((t) => t[1]).join('\n');
const preise = ab(lies('pages/preise/index.html'), 'id="prF10"', '</details>');
const agbEn = Object.entries(JSON.parse(lies('tools/i18n/dict/agb.en-overrides.json'))).filter(([k]) => k.startsWith('freunde.')).map(([, v]) => v).join('\n');
ok(agb.length > 2000 && dsText.length > 2000 && preise.length > 300 && agbEn.length > 2000, 'alle vier Texte gefunden');

// [Zusage deutsch, Zusage englisch, Beleg in der SQL]
const REGELN = [
  ['höchstens drei Tage alt', 'no more than three days old', "interval '3 days'"],
  ['spätestens der 14. Tag nach ihr', 'no later than the 14th day after it', 'v_heute > e.tag1 + 14'],
  ['frühestens 6 Stunden nach der Annahme', 'no earlier than 6 hours after acceptance', "e.gebunden_am + interval '6 hours'"],
  ['bekommt das neue Konto 7 Tage', 'the new account gets 7 days', "values (p_user, 7, 'eingeladen'"],
  ['die vierte Gutschrift innerhalb von 30 Tagen, sind es 9 Tage, höchstens einmal in 30 Tagen', 'you get 9 days, at most once in 30 days', 'then 9 else 7 end'],
  ['Mehr als vier Gutschriften innerhalb von 30 Tagen', 'no more than four credits within 30 days', 'werber_praemie = v_n < 4'],
  ['innerhalb von 12 Monaten gelöscht', 'within 12 months', "interval '12 months'"],
  ['Ihr Konto muss älter sein als das neue', 'your account must be older than the new one', 'v_seit >= v_ich.created_at'],
  ['es gilt der Kalendertag in Deutschland', 'the calendar day in Germany applies', "at time zone 'Europe/Berlin'"],
  ['werden die restlichen Tage an die gekaufte Laufzeit angehängt', 'the remaining days are added to the purchased term', 'greatest(now(), v_alt, private.bonus_bis(p_user))'],
];
const SQL = 'supabase/migrations-ausbilder/003_freunde.sql';
const sql = existsSync(join(WURZEL, SQL)) ? lies(SQL) : '';
for (const [de, en, beleg] of REGELN) {
  ok(agb.includes(de), 'AGB deutsch: ' + de);
  ok(agbEn.includes(en), 'AGB englisch: ' + en);
  if (sql) ok(sql.includes(beleg), `Datenbank passt nicht mehr zu „${de}“: ${beleg}`);
}

ok(dsText.includes('12 Monate nach der Annahme') && dsText.includes('Prüfwert'), 'DSGVO nennt Prüfwert und Löschfrist');
if (sql) ok(sql.includes('adresse_hash bytea') && sql.includes('on delete set null') && sql.includes("cron.schedule('freund-aufraeumen'"), 'Prüfwert, Kontolöschung und Löschlauf gibt es in der Datenbank');
// Was der Browser dafuer speichert, muss in der Datenschutzerklaerung stehen
const eintraege = [...new Set([...(lies('Assets/js/mwl-pass.js') + lies('Assets/js/freunde.js')).matchAll(/'(mwl_freund_[a-z_]+)'/g)].map((t) => t[1]))];
ok(eintraege.length > 0, 'es gibt lokale Einträge zu prüfen');
for (const e of eintraege) ok(dsText.includes(e), 'DSGVO nennt den lokalen Eintrag ' + e);
const tage = (lies('Assets/js/mwl-pass.js').match(/KONTO_TAGE = (\d+)/) || [])[1];
ok(!!tage && dsText.includes(`ersten ${tage} Tagen nach dem Anlegen`), 'DSGVO: Altersgrenze der Nachfrage = KONTO_TAGE (' + tage + ')');

// Einstiege: ueberall da, und nirgends als Kauf-Link (die Play-App blendet nur Kauf-Hinweise aus)
// Seit 28.12.2026 im Berichtsheft statt in der Seitenleiste der App: dort hat ihn niemand gefunden
const schein = ab(lies('pages/berichtsheft/index.html'), 'class="hf-schein"', '</a>');
ok(schein.includes('href="/freunde/"') && !schein.includes('data-bs-kauf') && !schein.includes('hidden'), 'Berichtsheft: Schein mit Link, immer sichtbar, kein Kauf-Link');
const ordner = lies('Assets/js/ordner.js');
ok(ordner.includes("url: '/berichtsheft/'") && !ordner.includes("url: '/freunde/'"), 'Navigation: kein doppelter Eintrag');
ok(ordner.includes("'/freunde/': 'heft'"), 'Navigation: die Seite liegt unter dem Reiter „Heft“');
ok(lies('components/core/schnellsuche.js').includes("{ id: 'freunde',"), 'Schnellsuche kennt den Eintrag');
const siegel = ab(lies('Assets/js/berichtsheft/bh-siegel.js'), 'bs-frei', '</p>');
ok(siegel.includes('/freunde/') && siegel.includes('/en/freunde/') && !siegel.includes('data-bs-kauf'), 'Sperr-Blatt: Link in beiden Sprachen, kein Kauf-Link');
ok(preise.includes('href="/freunde/"') && preise.includes('7 Tage'), 'Preisseite: Frage mit Link');

console.log(`freunde-recht: ${gut} ok, ${fehl} Fehler${sql ? '' : ' (ohne Datenbank-Abgleich)'}`);
process.exit(fehl ? 1 : 0);
