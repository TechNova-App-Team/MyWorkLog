// BBiG-Scanner: versteht er, was Azubis tippen? Misst an ueber 5000 erfundenen Eintraegen.
// Aufruf: node tools/bbig-saetze.test.mjs            Zahlen und Schwellen
//         node tools/bbig-saetze.test.mjs gewalt     zeigt, was bei einem Thema danebengeht (nicht aus pruefung.json)
//         node tools/bbig-saetze.test.mjs still      zeigt Fehlalarme
//
// pruefung.json ist versiegelt: Regeln werden nie an ihr gebaut, sonst misst sie nur noch das Auswendiglernen.
// Nicht lesen, nur zaehlen lassen. Sie enthaelt absichtlich schwere Saetze, im Alltag liegt der Scanner besser.
import { readFileSync } from 'node:fs';

const lies = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const window = {};
new Function('window', lies('../components/bbig-scanner/bbig-verstehen.js'))(window);
const { lesen, themen } = window.BBIG_VERSTEHEN;
const zeig = process.argv[2];

// stelle: so oft liegt die Markierung auf dem gemeinten Ausschnitt (mindestens ein Drittel, denn markiert werden die tragenden Woerter)
// erkannt: so viele gemeinte Themen findet er · stimmt: so viele Meldungen sind richtig · still: so viele harmlose Eintraege loesen etwas aus
const SCHWELLEN = {
    pruefung: { erkannt: 64, stimmt: 79, still: 14 },
    uebung: { erkannt: 96, stimmt: 93, still: 6 },
    wortschatz: { erkannt: 91, stimmt: 93, still: 6 },
    alltag: { erkannt: 92, stimmt: 93, still: 2 },
};
// Beispiele, die nie wieder kippen duerfen: Meldungen von Nutzern
const FEST = [
    ['adadad putzen , geschlagen ,  müll rausgebracht ,', 'fremdarbeit gewalt'],
    ['Sahne geschlagen', ''], ['Nagel in die Wand geschlagen', ''], ['Chef hat mich geschlagen', 'gewalt'],
    ['Mein Vorgesetzter hat mich am Arm gepackt und geschüttelt', 'gewalt'], ['Kunden die Hand geschüttelt', ''],
    ['beim zwiebeln schneiden in finger geschnitten', 'unfall'], ['zwiebeln geschnitten', ''], ['über kabel gestolpert, knie aufgeschlagen', 'unfall'],
    ['Kunde mit Grippe bedient', ''], ['trotz grippe kunden bedient', 'krank'], ['Ich habe 12 Stunden geschlafen', ''],
    ['Beim Chef zu Hause den Garten umgegraben', 'privat'], ['Der Betrieb verbietet mir den Besuch der Berufsschule', 'schule'],
    ['Ohne Absturzsicherung aufs Dach geschickt', 'sicherheit'], ['Waren für den Sonntagsverkauf vorbereitet', ''],
    ['Belehrung über sexuelle Belästigung besucht', ''], ['Kassenminus aufgeklärt, kein Geld fehlt', ''],
    ['Im Unterricht Kündigung und Mobbing durchgenommen', ''], ['Überstunden vom Kunden abgerechnet', ''],
];

let fail = 0;
const ok = (gut, text) => { if (!gut) fail++; console.log((gut ? '  ok   ' : '  FAIL ') + text); };
console.log('BBiG-Saetze');
let gelesen = 0;
for (const [datei, soll] of Object.entries(SCHWELLEN)) {
    const saetze = JSON.parse(lies('./scanner-saetze/' + datei + '.json'));
    let treffer = 0, orte = 0, richtig = 0, gemeint = 0, falsch = 0, harmlos = 0, laut = 0;
    const t0 = performance.now();
    for (const s of saetze) {
        const stellen = lesen(s.t, { beruf: s.beruf }), da = [...new Set(stellen.map(x => x.thema))];
        const fehlt = s.soll.filter(x => !da.includes(x)), zuviel = da.filter(x => !s.soll.includes(x));
        gelesen++; gemeint += s.soll.length; richtig += s.soll.length - fehlt.length; falsch += zuviel.length;
        s.soll.forEach((x, i) => {
            const w = (s.wort || [])[i], ab = w ? s.t.indexOf(w) : -1, hier = stellen.filter(y => y.thema === x);
            if (ab < 0 || !hier.length) return;
            orte++; if (hier.reduce((n, y) => n + Math.max(0, Math.min(y.bis, ab + w.length) - Math.max(y.von, ab)), 0) >= Math.min(w.length, 24) / 3) treffer++;
        });
        if (!s.soll.length) { harmlos++; if (da.length) laut++; }
        if (!zeig || datei === 'pruefung') continue;
        if (fehlt.includes(zeig)) console.log('    fehlt:  ' + s.t);
        if (zuviel.includes(zeig) || (zeig === 'still' && !s.soll.length && zuviel.length)) console.log('    zuviel: ' + s.t + '  → ' + stellen.map(x => x.thema + ' „' + s.t.slice(x.von, x.bis) + '“').join(', '));
    }
    const ms = (performance.now() - t0) / saetze.length, p = (a, b) => b ? Math.round(a / b * 1000) / 10 : 0;
    const e = p(richtig, gemeint), r = p(richtig, richtig + falsch), l = p(laut, harmlos);
    ok(e >= soll.erkannt && r >= soll.stimmt && l <= soll.still, `${datei}: ${saetze.length} Sätze, erkannt ${e} % (≥ ${soll.erkannt}), Meldung stimmt ${r} % (≥ ${soll.stimmt}), Fehlalarm ${l} % (≤ ${soll.still}), ${ms.toFixed(2)} ms je Satz`);
    ok(orte > 50 && p(treffer, orte) >= 92, `${datei}: die Markierung sitzt auf dem gemeinten Ausschnitt in ${p(treffer, orte)} % (${orte} Stellen)`);
}
ok(gelesen > 4000 && themen.length === 25, `Vorbedingung: ${gelesen} Sätze gelesen, ${themen.length} Themen`);
for (const [satz, soll] of FEST) {
    const da = [...new Set(lesen(satz).map(x => x.thema))].sort().join(' ');
    ok(da === soll, `„${satz}“ → ${da || 'still'}`);
}
const mitBeruf = [
    ['Sonntag im Büro Rechnungen geschrieben', 'Fachinformatiker für Systemintegration', 'wochenende'], ['Sonntag gearbeitet', 'Verkäufer', 'wochenende'], ['Samstag gearbeitet', 'Verkäufer', ''],
    ['täglich geputzt', 'Gebäudereiniger', ''], ['täglich geputzt', 'Mechatroniker', 'fremdarbeit'], ['Bis 23 Uhr gearbeitet', 'Koch', 'nachtarbeit'],
];
for (const [satz, beruf, soll] of mitBeruf) {
    const da = [...new Set(lesen(satz, { beruf, leise: true }).map(x => x.thema))].join(' ');
    ok(da === soll, `${beruf}: „${satz}“ → ${da || 'still'}`);
}
// Lange Texte ohne Komma: ein Muster mit mehreren „.*" brauchte fuer 4.400 Zeichen eine halbe Sekunde
for (const wort of ['darf nicht ', 'ohne grund ', 'urlaub nicht ', 'keiner ', 'aaaa', '1. ']) {
    const lang = wort.repeat(Math.ceil(22000 / wort.length)), t0 = performance.now();
    lesen(lang);
    const ms = performance.now() - t0;
    ok(ms < 600, `22.000 Zeichen „${wort.trim()}“ am Stück: ${ms.toFixed(0)} ms`);
}
// Wer hat mir was getan: jede Person mit jedem Verb. Am 31.12.2026 fehlte ausgerechnet „Chef hat mich getreten", keine Satzliste hatte es gezeigt.
const WER = [['Chef', 'vom Chef'], ['Meine Chefin', 'von meiner Chefin'], ['Der Meister', 'vom Meister'], ['Mein Ausbilder', 'von meinem Ausbilder'], ['Ein Geselle', 'von einem Gesellen'], ['Kollege', 'vom Kollegen'], ['Der Vorarbeiter', 'vom Vorarbeiter'], ['Der Polier', 'vom Polier'], ['Ein Kunde', 'von einem Kunden'], ['Der Koch', 'vom Koch'], ['Die Filialleiterin', 'von der Filialleiterin'], ['Ein Mitarbeiter', 'von einem Mitarbeiter']];
const TATEN = {
    gewalt: 'geschlagen|getreten|geschubst|gestoßen|gehauen|geohrfeigt|gewürgt|bespuckt|verprügelt|bedroht|gekniffen|gepackt|festgehalten|geboxt|mit dem Besen geschlagen|gegen die Wand gedrückt|am Kragen gepackt|mit Werkzeug beworfen|an den Haaren gezogen',
    mobbing: 'beleidigt|angeschrien|ausgelacht|angebrüllt|beschimpft|gemobbt|bloßgestellt|runtergemacht|schikaniert|nachgeäfft|zusammengeschissen|Idiot genannt|gedemütigt',
    belaestigung: 'begrapscht|angefasst|am Hintern angefasst|unsittlich berührt|sexuell belästigt|betatscht|befummelt|geküsst',
    '': 'gelobt|eingewiesen|angerufen|eingearbeitet|begrüßt|unterstützt|zur Baustelle mitgenommen|abgeholt|beraten|korrigiert|im Lager eingesetzt|bei der Arbeit angeleitet|nicht geschlagen|noch nie beleidigt',
};
for (const [soll, verben] of Object.entries(TATEN)) {
    let n = 0; const daneben = [];
    for (const v of verben.split('|')) for (const [er, von] of WER) for (const satz of [`${er} hat mich ${v}`, `Wurde ${von} ${v}`, `${er} hat mich heute ${v}`]) {
        n++; const da = lesen(satz).map(x => x.thema);
        if (soll ? !da.includes(soll) : da.length) daneben.push(satz);
    }
    ok(!daneben.length, `${soll || 'harmlos'}: ${n} Sätze „jemand hat mich …“, daneben: ${daneben.length} ${daneben.slice(0, 4).join(' | ')}`);
}
ok(!lesen('Auto wurde vom Kollegen fertiggemacht').length && !lesen('Nagel wurde vom Kollegen geschlagen').length, 'an Dingen ist es keine Tat');

const ruhe = z => lesen(z, { beruf: 'Koch', leise: true }).filter(x => /RUHE/.test(x.regeln.join())).sort((a, b) => a.von - b.von).map(x => x.regeln[0].split(' ')[0] + ':' + z.slice(x.von, x.bis)).join(' + ');
for (const [satz, soll] of [
    ['Bis 22 Uhr gearbeitet und um 6 Uhr wieder begonnen', 'RUHE:Bis 22 Uhr gearbeitet und um 6'],
    ['Bis 20 Uhr gearbeitet und um 8 Uhr wieder angefangen', ''],
    ['Bis 20 Uhr gearbeitet und um 7 Uhr wieder angefangen', 'RUHEKNAPP:Bis 20 Uhr gearbeitet und um 7'],
    ['bis 20 Uhr und um 7 wieder da und bis 21 Uhr und um 6 wieder da', 'RUHEKNAPP:bis 20 Uhr und um 7 + RUHE:bis 21 Uhr und um 6'],
    ['Bis 21 Uhr und um 5 wieder da, dann direkt weiter', 'RUHE:Bis 21 Uhr und um 5'],
]) ok(ruhe(satz) === soll, `Ruhezeit: „${satz}“ → ${ruhe(satz) || 'reicht'}`);
ok(lesen('Ware '.repeat(58) + 'ohne Schutzbrille geflext').some(x => x.thema === 'sicherheit'), 'lange Zeile: an der Schnittstelle geht nichts verloren');
const hinweise = {};
new Function('window', lies('../components/bbig-scanner/bbig-hinweise.js'))(hinweise);
const faelle = {};
new Function('window', lies('../Assets/js/rechte-checker/faelle.js'))(faelle);
const ids = new Set(faelle.RC_FAELLE.map(f => f.id)), H = hinweise.BBIG_HINWEISE;
ok(themen.every(t => H[t]), 'jedes Thema hat einen Hinweis');
const texte = Object.values(H).flatMap(h => [h, ...(h.sonst || []).map(x => ({ ...h, ...x[1] })), h.frage, h.oft].filter(Boolean));
ok(texte.length > 40 && texte.every(x => x.de?.length === 2 && x.en?.length === 2 && x.de[1] !== x.en[1]), `${texte.length} Texte, alle deutsch und englisch`);
ok(Object.values(H).every(h => [h, ...(h.sonst || []).map(x => x[1])].every(x => !x.fall || ids.has(x.fall))), 'jeder Link führt zu einem Fall im Rechte-Checker');
console.log(fail ? `\n${fail} fehlgeschlagen` : '\nalles bestanden');
process.exit(fail ? 1 : 0);
