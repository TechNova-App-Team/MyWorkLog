// ═══ AUSBILDER-BUEHNE TEST ═══
// Prueft den Rahmen des Cockpits (seit v10.3.0) an der ECHTEN Seite in jsdom,
// gefahren mit den Demo-Daten: Buehne mit einem Faden je Azubi, Reiter in der
// Kopfleiste, gruppierte Liste, Sammel-Auswahl.
//
// Was hier leicht kippt:
//  - Auswahl gilt nur fuer SICHTBARE Wochen. Bis v10.2.5 blieb sie beim
//    Filterwechsel stehen und „bestätigen“ zeichnete ungesehene Wochen mit ab.
//  - Die Faeden duerfen keine Luecke erfinden: vor der ersten Woche und in der
//    laufenden Woche fehlt nichts.
//  - A und R sind Entscheidungen. Mit dem Fokus auf einem Reiter tun sie nichts.
//  - Ohne Lichtmodul (Datei blockiert, kein Canvas) laeuft alles weiter.
//
// Lauf: node tools/ausbilder-buehne.test.mjs
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

let pass = 0, fail = 0;
const ok = (n, c, mehr) => { c ? (pass++, console.log('  ok    ' + n)) : (fail++, console.log('  FEHLT ' + n + (mehr === undefined ? '' : '  [' + mehr + ']'))); };
const lies = p => readFileSync(p, 'utf8').split('\r\n').join('\n');
const SEITE = lies('pages/ausbilder/index.html');
const DEMO = lies('Assets/js/ausbilder-demo.js');
const B2B = lies('Assets/js/berichtsheft/bh-b2b.js');

async function starten({ licht = true, pfad = '/ausbilder/?demo', lang = 'de', schmal = false } = {}) {
    const s = { buehneBreit: 900 };
    const dom = new JSDOM(SEITE.replace('<html lang="de"', '<html lang="' + lang + '"'), {
        url: 'http://localhost' + pfad, runScripts: 'outside-only', pretendToBeVisual: true
    });
    const w = dom.window, doc = w.document;
    w.Element.prototype.scrollIntoView = function () {};
    w.scrollTo = function () {};
    w.matchMedia = q => ({ matches: schmal && q.includes('max-width'), addEventListener() {}, addListener() {} });
    // jsdom rechnet kein Layout: feste Masse, damit fadenMessen() wirklich laeuft.
    w.Element.prototype.getBoundingClientRect = function () {
        return this.classList.contains('abb-spur')
            ? { left: 100, right: 620, top: 0, bottom: 34, width: 520, height: 34 }
            : { left: 0, right: s.buehneBreit, top: 0, bottom: 200, width: s.buehneBreit, height: 200 };
    };
    const rufe = { setzen: [], puls: [], zeigen: [], betonen: [], start: 0, stopp: 0 };
    if (licht) w.AusbilderLicht = {
        bauen() {}, setzen(o) { rufe.setzen.push(o); }, puls(b, k) { rufe.puls.push([b, k]); },
        zeigen(b, k) { rufe.zeigen.push([b, k]); }, betonen(m) { rufe.betonen.push(m); },
        start() { rufe.start++; }, stopp() { rufe.stopp++; }, laeuft() { return true; }
    };
    const fehler = [];
    w.addEventListener('error', e => fehler.push(e.message));
    w.eval(B2B);
    const geladen = new Promise(fertig => {
        const echt = doc.head.appendChild.bind(doc.head);
        doc.head.appendChild = el => {
            if (el.tagName !== 'SCRIPT') return echt(el);
            w.eval(DEMO);
            fertig(el.onload());
            return el;
        };
    });
    w.eval([...doc.scripts].find(s => s.textContent.includes('function demoStarten()')).textContent);
    await geladen;
    return Object.assign(s, { w, doc, rufe, fehler, $: q => doc.querySelector(q), $$: q => [...doc.querySelectorAll(q)] });
}
const warte = ms => new Promise(r => setTimeout(r, ms));
const klick = (s, el) => el.dispatchEvent(new s.w.MouseEvent('click', { bubbles: true, cancelable: true }));
const taste = (s, el, key) => el.dispatchEvent(new s.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const ankreuzen = (s, el) => { el.checked = !el.checked; el.dispatchEvent(new s.w.Event('change', { bubbles: true })); };

// ── 1. Buehne ────────────────────────────────────────────────────────
console.log('\n▶ Buehne');
{
    const s = await starten();
    ok('Satz sagt, was wartet', s.$('.abb-satz')?.textContent === '6 Wochen warten auf Sie.', s.$('.abb-satz')?.textContent);
    ok('ein Faden je Azubi', s.$$('.abb-bahn').length === 3);
    ok('Reihenfolge der Faeden = Reihenfolge der Liste',
        s.$$('.abb-name .nur-breit').map(e => e.textContent).join() === s.$$('.abq-gruppe .abq-wer').map(e => e.textContent).join());
    const o = s.rufe.setzen.at(-1);
    ok('Licht bekommt die Bahnen und laeuft', !!o && o.bahnen.length === 3 && s.rufe.start > 0);
    // Das Lichtmodul rechnet Mitte = x0 + (w + 0.5) * step. Bis zur Gegenpruefung stand hier
    // „x0 ist die Mitte“: der Test hielt den Versatz fest, statt ihn zu finden.
    const modul = lies('Assets/js/ausbilder-licht.js');
    ok('Gegenprobe: das Modul zaehlt die halbe Spalte selbst dazu', modul.includes('L.x0 + (i + 0.5) * L.step'));
    ok('x0 ist der linke Rand der ersten Woche', Math.abs(o.x0 - 100) < 0.01, o.x0);
    const wo = o.bahnen[0].indexOf('wartet') >= 0 ? o.bahnen[0].indexOf('wartet') : o.bahnen[0].indexOf('alarm');
    const spur0 = s.$('.abb-spur');
    spur0.dispatchEvent(new s.w.MouseEvent('click', { bubbles: true, clientX: o.x0 + (wo + 0.5) * o.step }));
    const leuchtet = s.rufe.zeigen.at(-1);
    ok('Klick auf den Strahl oeffnet genau diese Woche', leuchtet[0] === 0 && leuchtet[1] === wo, leuchtet.join() + ' statt 0,' + wo);
    ok('alle offenen Wochen leuchten', o.bahnen.flat().filter(z => z === 'wartet' || z === 'alarm').length === 6);
    ok('keine Luecke vor der ersten Woche', o.bahnen.every(b => b.findIndex(z => z === 'fehlt') > b.findIndex(z => z && z !== 'fehlt')));
    ok('Gegenprobe: es gibt ueberhaupt Luecken', o.bahnen.flat().includes('fehlt'));
    ok('die laufende Woche fehlt nie', o.bahnen.every(b => b.at(-1) !== 'fehlt'));
    const summe = s.$$('.abb-text').map(e => +(e.textContent.match(/(\d+) fehlen/) || [0, 0])[1]).reduce((a, b) => a + b, 0);
    ok('Zahl der Luecken im Text = Luecken im Licht', summe === o.bahnen.flat().filter(z => z === 'fehlt').length, summe);

    klick(s, s.$('.abb-name[data-ai="1"]'));
    ok('Name filtert auf den Azubi', s.$$('.abq-gruppe').length === 1 && s.$('.abb-name[data-ai="1"]').getAttribute('aria-pressed') === 'true');
    ok('… und das Licht betont nur ihn', s.rufe.betonen.at(-1)?.filter(b => b[0]).length === 1);
    klick(s, s.$('.abb-name[data-ai="1"]'));
    ok('noch ein Klick zeigt wieder alle', s.$$('.abq-gruppe').length === 3 && s.rufe.betonen.at(-1) === null);
    ok('keine Skriptfehler', s.fehler.length === 0, s.fehler.join());
    s.w.close();
}

// ── 2. Auswahl nur, was man sieht ────────────────────────────────────
console.log('\n▶ Sammel-Auswahl');
{
    const s = await starten();
    const offenVorher = s.$$('.abq-row').length;
    [0, 1].forEach(i => ankreuzen(s, s.$$('.abq-check input')[i]));   // je neu holen: die Liste zeichnet nach jedem Haken neu
    ok('Gegenprobe: zwei Wochen gewaehlt', s.$('.abq-sammel-n')?.textContent === '2 Wochen ausgewählt');
    const wahl = s.$('#abqAzubi'); wahl.value = '1'; wahl.dispatchEvent(new s.w.Event('change', { bubbles: true }));
    ok('Azubi-Filter: ausgeblendete Wochen sind abgewaehlt', s.$('#abqSammel').hidden === true);
    klick(s, s.$('[data-ansicht="azubis"]')); klick(s, s.$('[data-ansicht="pruefen"]'));
    const w2 = s.$('#abqAzubi'); w2.value = ''; w2.dispatchEvent(new s.w.Event('change', { bubbles: true }));
    ok('… und tauchen beim Zurueckwechseln nicht wieder auf', s.$('#abqSammel').hidden === true && s.$$('.abq-row').length === offenVorher);

    ankreuzen(s, s.$$('.abq-check input')[0]);
    const suche = s.$('#abqSuche'); suche.value = 'KW 47'; suche.dispatchEvent(new s.w.Event('input', { bubbles: true }));
    await warte(400);
    ok('Suche waehlt Ausgeblendetes ebenfalls ab', s.$('#abqSammel').hidden === true);
    suche.value = ''; suche.dispatchEvent(new s.w.Event('input', { bubbles: true }));
    await warte(400);

    [0, 1].forEach(i => ankreuzen(s, s.$$('.abq-check input')[i]));   // je neu holen: die Liste zeichnet nach jedem Haken neu
    klick(s, s.$('[data-q="sel-ok"]'));
    await warte(1500);
    ok('Gegenprobe: sichtbar Gewaehltes wird abgezeichnet', s.$$('.abq-row').length === offenVorher - 2, s.$$('.abq-row').length);
    ok('dabei laeuft je Woche ein Puls durch den Faden', s.rufe.puls.length === 2, s.rufe.puls.length);
    s.w.close();
}

// ── 3. Reiter in der Kopfleiste ──────────────────────────────────────
console.log('\n▶ Reiter und Tasten');
{
    const s = await starten();
    ok('Reiter stehen in der Kopfleiste', s.$$('.ab-head [role="tab"]').length === 5 && s.$$('#abKonto [role="tab"]').length === 0);
    const an = () => s.$('.abk-reiter.is-an').dataset.ansicht;
    s.$('#abkR-pruefen').focus();
    taste(s, s.$('#abkR-pruefen'), 'ArrowRight');
    ok('Pfeil rechts wechselt und nimmt den Fokus mit', an() === 'azubis' && s.doc.activeElement.id === 'abkR-azubis');
    ok('nur EIN Reiter liegt in der Tab-Folge', s.$$('[role="tab"][tabindex="0"]').length === 1);
    ok('ohne Buehne steht das Licht still', s.rufe.stopp > 0 && !s.$('#abBuehne'));
    klick(s, s.$('#abkR-team'));
    ok('Team zeigt Firma und Nachweis', /Musterwerk/.test(s.$('.abk-firmakarte')?.textContent || '') && !!s.$('#abkImpErgebnis'));
    klick(s, s.$('#abpHinweis [data-ansicht="paesse"]'));
    ok('der Hinweis fuehrt zu den Paessen und verschwindet dort', an() === 'paesse' && !s.$('#abpHinweis'));
    klick(s, s.$('#abkR-pruefen'));
    const vorher = s.$$('.abq-row').length;
    s.$('#abkR-pruefen').focus();
    taste(s, s.$('#abkR-pruefen'), 'a');
    await warte(1200);
    ok('A mit Fokus auf einem Reiter zeichnet NICHT ab', s.$$('.abq-row').length === vorher);
    s.doc.activeElement.blur();
    taste(s, s.doc.body, 'a');
    await warte(1200);
    ok('Gegenprobe: A im Stapel zeichnet ab', s.$$('.abq-row').length === vorher - 1);
    s.w.close();
}

// ── 4. Groessen: 0, 1 und 15 Azubis, Fremdtext im Namen ──────────────
console.log('\n▶ 0, 1, 15 Azubis');
{
    const s = await starten();
    const h = s.w.__abKonto;
    ok('Testhaken da', !!h && typeof h.setDaten === 'function');
    const basis = await s.w.BHB2B.azubiBerichte();
    const kopie = az => Object.assign({}, basis, { azubis: az });

    h.setDaten(kopie([])); h.renderKonto();
    ok('0 Azubis: Einladen statt leerer Buehne', !s.$('#abBuehne') && s.$('.abk-start-t')?.textContent === 'Noch ist kein Azubi verbunden.' && !!s.$('.abk-start-los'));
    ok('0 Azubis: Team bleibt erreichbar', !!s.$('#abkR-team'));

    h.setDaten(kopie([{ userId: 'n', name: 'Neu Hier', berichte: [] }])); h.renderKonto();
    ok('1 Azubi ohne Woche: ehrlicher Satz, keine Luecke', s.$('.abb-satz').textContent === 'Noch keine Woche eingereicht.' && !s.rufe.setzen.at(-1).bahnen.flat().includes('fehlt'));

    const viele = Array.from({ length: 15 }, (_, i) => Object.assign({}, basis.azubis[i % 3], { userId: 'v' + i, name: 'Azubi Nr' + i }));
    h.setDaten(kopie(viele)); h.renderKonto();
    ok('15 Azubis: vier Faeden und „11 weitere“', s.$$('.abb-bahn').length === 4 && s.$('.abb-mehr')?.textContent === '11 weitere', s.$('.abb-mehr')?.textContent);
    klick(s, s.$('.abb-mehr'));
    ok('aufgeklappt alle fuenfzehn', s.$$('.abb-bahn').length === 15 && s.rufe.setzen.at(-1).bahnen.length === 15);

    const boese = '<img src=x onerror=alert(1)>"';
    h.setDaten(Object.assign(kopie([Object.assign({}, basis.azubis[0], { name: boese })]), { betrieb: boese })); h.renderKonto();
    ok('Name und Betrieb kommen als Text an, nicht als Element', !s.$('.ab-head img, #abKonto img') && s.$('.abb-name .nur-breit').textContent === boese);
    ['azubis', 'team'].forEach(k => klick(s, s.$('#abkR-' + k)));
    ok('… auch in Azubis und Team', !s.$('.ab-head img, #abKonto img'));
    s.w.close();
}

// ── 5. Zwei Berichte in derselben Woche ──────────────────────────────
console.log('\n▶ Zwei Berichte in einer Woche');
{
    const s = await starten();
    const h = s.w.__abKonto, basis = await s.w.BHB2B.azubiBerichte();
    const offen = basis.azubis[0].berichte.find(b => !b.freigabe && b.status === 'complete');
    const zurueck = Object.assign({}, offen, { id: 'zweiter', freigabe: { entscheidung: 'rejected' } });
    const az = Object.assign({}, basis.azubis[0], { berichte: [offen, zurueck] });
    for (const reihe of [[offen, zurueck], [zurueck, offen]]) {
        h.setDaten(Object.assign({}, basis, { azubis: [Object.assign({}, az, { berichte: reihe })] })); h.renderKonto();
        const z = s.rufe.setzen.at(-1).bahnen[0].filter(x => x && x !== 'fehlt');
        ok('der offene Bericht gewinnt gegen den zurueckgegebenen', z.length === 1 && z[0] === 'wartet', z.join());
    }
    const o = s.rufe.setzen.at(-1), k = o.bahnen[0].indexOf('wartet');
    s.$('.abb-spur').dispatchEvent(new s.w.MouseEvent('click', { bubbles: true, clientX: 100 + (k + 0.5) * o.step }));
    ok('Klick auf die Woche zeigt BEIDE Berichte', s.$$('.abq-row').length === 2, s.$$('.abq-row').length);

    // Dieselbe Kalenderwoche ein Jahr frueher gehoert nicht dazu
    const jahrZurueck = iso => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - 364); return d.toLocaleDateString('sv'); };
    const alt = Object.assign({}, offen, { id: 'vorjahr', datum_von: jahrZurueck(offen.datum_von), datum_bis: jahrZurueck(offen.datum_bis) });
    h.setDaten(Object.assign({}, basis, { azubis: [Object.assign({}, az, { berichte: [offen, zurueck, alt] })] })); h.renderKonto();
    const o2 = s.rufe.setzen.at(-1);
    s.$('.abb-spur').dispatchEvent(new s.w.MouseEvent('click', { bubbles: true, clientX: 100 + (o2.bahnen[0].lastIndexOf('wartet') + 0.5) * o2.step }));
    ok('… und nicht dieselbe KW aus dem Vorjahr', s.$$('.abq-row').length === 2 && !s.$('.abq-row[data-bid="vorjahr"]'), s.$$('.abq-row').length);
    const donnerstag = new Date(offen.datum_von + 'T12:00:00'); donnerstag.setDate(donnerstag.getDate() + 3);
    ok('die Suche nennt das Jahr', s.$('#abqSuche').value === 'KW ' + offen.kw + '/' + donnerstag.getFullYear(), s.$('#abqSuche').value);
    s.w.close();
}

// ── 5b. Handy: entschieden wird nur, was man sieht ───────────────────
console.log('\n▶ Handy');
{
    const s = await starten({ schmal: true });
    const vorher = s.$$('.abq-row').length;
    s.$('.abb-name').focus();
    klick(s, s.$('.abb-name')); klick(s, s.$('.abb-name'));
    taste(s, s.doc.body, 'a');
    await warte(1200);
    ok('Liste offen: A zeichnet die unsichtbare Woche nicht ab', s.$$('.abq-row').length === vorher, s.$$('.abq-row').length);

    ankreuzen(s, s.$$('.abq-check input')[0]);
    klick(s, s.$$('.abq-open')[1]);
    ok('Gegenprobe: Woche offen, Auswahl noch da', s.doc.body.classList.contains('ist-woche') && s.$('.abq-sammel-n').textContent === '1 Woche ausgewählt');
    klick(s, s.$('[data-q="sel-ok"]'));
    await warte(1200);
    ok('in der offenen Woche wird keine andere mit abgezeichnet', s.$$('.abq-row').length === vorher, s.$$('.abq-row').length);
    ok('… die Leiste dazu ist per CSS weg', lies('Assets/css/ausbilder-buehne.css').includes('body.ist-woche .abq-sammel { display: none; }'));
    klick(s, s.$('[data-q="sel-weg"]'));

    const gesetzt = s.rufe.setzen.length;
    s.buehneBreit = 0;                                   // Buehne ist ausgeblendet, waehrend die Woche offen ist
    taste(s, s.doc.body, 'a');
    await warte(1200);
    ok('Gegenprobe: in der offenen Woche entscheidet A', s.$$('.abq-row').length === vorher - 1, s.$$('.abq-row').length);
    ok('Gegenprobe: ohne Breite wird nicht gezeichnet', s.rufe.setzen.length === gesetzt);
    s.buehneBreit = 900;
    klick(s, s.$('[data-q="liste"]'));
    ok('zurueck zur Liste: die Faeden sind wieder da', s.rufe.setzen.length > gesetzt);

    klick(s, s.$$('.abq-open')[0]);
    klick(s, s.$('[data-m="team"]'));
    ok('Team aus der offenen Woche: die Reiterleiste kommt zurueck', !s.doc.body.classList.contains('ist-woche') && s.$('#abkR-team').getAttribute('aria-selected') === 'true');
    ok('keine Skriptfehler', s.fehler.length === 0, s.fehler.join());
    s.w.close();
}

// ── 5c. Zaehlen: lange Berichte, Entwuerfe, IHK, Kalendertage ────────
console.log('\n▶ Zaehlen');
{
    const s = await starten();
    const h = s.w.__abKonto, basis = await s.w.BHB2B.azubiBerichte();
    const muster = basis.azubis[0].berichte.find(b => !b.freigabe && b.status === 'complete');
    const tag = n => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + n); return d.toLocaleDateString('sv'); };   // Montag dieser Woche + n
    const mit = (...berichte) => {
        h.setDaten(Object.assign({}, basis, { azubis: [Object.assign({}, basis.azubis[0], { berichte: berichte.map((b, i) => Object.assign({}, muster, { id: 'b' + i }, b)) })] }));
        h.renderKonto();
        return s.rufe.setzen.at(-1).bahnen[0].filter(Boolean);
    };
    const signiert = { freigabe: { entscheidung: 'approved', erstellt_at: new Date().toISOString() } };

    ok('Gegenprobe: ein einwoechiger Bericht laesst die Folgewoche fehlen', mit({ datum_von: tag(-14), datum_bis: tag(-10) }).join() === 'wartet,fehlt');
    ok('ein Bericht ueber zwei Wochen deckt beide ab', mit({ datum_von: tag(-14), datum_bis: tag(-3) }).join() === 'wartet,wartet');
    ok('… und es gibt nichts anzumahnen', !s.$('.abb-glocke[data-q]') && !/fehl/.test(s.$('.abb-text').textContent), s.$('.abb-text').textContent);

    mit({ datum_von: tag(-7), datum_bis: tag(-3), status: 'incomplete' });
    ok('ein liegengebliebener Entwurf ist nicht „alles geprüft“', s.$('.abb-text').textContent === '1 in Arbeit', s.$('.abb-text').textContent);
    mit(Object.assign({ datum_von: tag(-7), datum_bis: tag(-3) }, signiert));
    ok('Gegenprobe: abgezeichnet heisst „alles geprüft“', s.$('.abb-text').textContent === 'alles geprüft', s.$('.abb-text').textContent);

    mit({ datum_von: tag(-7), datum_bis: tag(-3), status: 'signed', quelle: 'ihk-import' });
    const filterZahl = s.$('[data-filter="erledigt"]').textContent;
    klick(s, s.$('[data-ansicht="azubis"]'));
    ok('IHK-Unterschrift zaehlt in beiden Ansichten gleich', /1$/.test(filterZahl) && s.$('.abz-satz').textContent.startsWith('1 von 1 '), filterZahl + ' | ' + s.$('.abz-satz').textContent);
    klick(s, s.$('[data-ansicht="pruefen"]'));

    const inTagen = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
    const unter = n => { mit({ datum_von: inTagen(n - 4), datum_bis: inTagen(n) }); return s.$('.abb-unter').textContent; };
    ok('Kalendertage: gestern, vor 8 Tagen, heute, morgen, in 14 Tagen',
        /endete gestern/.test(unter(-1)) && /endete vor 8 Tagen/.test(unter(-8)) && /endet heute/.test(unter(0)) && /endet morgen/.test(unter(1)) && /endet in 14 Tagen/.test(unter(14)),
        [-1, -8, 0, 1, 14].map(unter).join(' | '));

    mit({ datum_von: tag(-7 * 116), datum_bis: tag(-7 * 116 + 4) });
    ok('mehr als ein Jahr: die Buehne sagt, dass sie nur 12 Monate zeigt', s.$('.abb-frist')?.textContent === 'letzte 12 Monate');
    klick(s, s.$('[data-ansicht="azubis"]'));
    const erste = new Date(tag(-7 * 115) + 'T12:00:00');
    ok('die aelteste Luecke ist wirklich die aelteste', s.$('.abk-er-info').textContent.includes(String(erste.getFullYear())) && s.$('.abk-er-info').textContent.includes('115 Wochen'), s.$('.abk-er-info').textContent);

    ok('Einladen und Konto haben schmal einen Namen', !!s.$('.abk-einladen').getAttribute('aria-label') && !!s.$('#abkMenueKnopf').getAttribute('aria-label'));
    ok('keine Skriptfehler', s.fehler.length === 0, s.fehler.join());
    s.w.close();
}

// ── 5d. Kalenderwoche am Jahreswechsel ───────────────────────────────
console.log('\n▶ Kalenderwoche');
{
    const hol = name => { const a = SEITE.indexOf('        function ' + name + '('); return SEITE.slice(a, SEITE.indexOf('\n        }\n', a) + 11); };
    const kwVon = new Function(hol('montagVon') + hol('isoDatum') + hol('kwVon') + 'return kwVon;')();
    const soll = { '2026-12-28': '53/2026', '2027-01-04': '1/2027', '2024-12-30': '1/2025', '2020-12-28': '53/2020', '2026-03-23': '13/2026', '2026-03-30': '14/2026', '2026-10-26': '44/2026' };
    const ist = Object.keys(soll).map(d => { const k = kwVon(d); return k.kw + '/' + k.jahr; });
    ok('KW und Jahr stimmen am Jahreswechsel und an der Zeitumstellung', ist.join() === Object.values(soll).join(), ist.join());
}

// ── 6. Ohne Lichtmodul, und auf Englisch ─────────────────────────────
console.log('\n▶ Ohne Licht, Englisch');
{
    const s = await starten({ licht: false });
    ok('ohne Lichtmodul: Text der Buehne vollstaendig', s.$$('.abb-text').length === 3 && s.$$('.abq-row').length === 6 && s.fehler.length === 0, s.fehler.join());
    s.w.close();
    const e = await starten({ lang: 'en' });
    ok('EN: Satz und Faeden uebersetzt', e.$('.abb-satz').textContent === '6 weeks are waiting for you.' && /to review/.test(e.$('.abb-text').textContent));
    const deutsch = /\b(Woche|Wochen|prüfen|fehlen|heute|Azubi|Älteste|gesamt|zuerst)\b/;
    const reste = e.$$('.ab-head, #abBuehne, .abq-liste, .abq-dkopf').map(x => x.textContent).join(' ').match(deutsch);
    ok('EN: kein deutsches Wort im Rahmen', !reste, reste && reste[0]);
    e.w.close();
}

console.log('\nausbilder-buehne: ' + pass + ' ok, ' + fail + ' fehlgeschlagen');
process.exit(fail || !pass ? 1 : 0);
