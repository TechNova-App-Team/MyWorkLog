// ═══ AUSBILDER-BUEHNE TEST ═══
// Prueft den Rahmen des Cockpits an der ECHTEN Seite in jsdom, gefahren mit den
// Demo-Daten: Buehne mit dem Heft als Blattreihe, Reiter in der Kopfleiste,
// gruppierte Liste, Sammel-Auswahl.
//
// Was hier leicht kippt:
//  - Auswahl gilt nur fuer SICHTBARE Wochen. Bis v10.2.5 blieb sie beim
//    Filterwechsel stehen und „bestätigen“ zeichnete ungesehene Wochen mit ab.
//  - Das Heft darf keine Luecke erfinden: vor der ersten Woche und in der
//    laufenden Woche fehlt nichts.
//  - Wer Annas Heft prueft, bleibt bei Anna: die Reihenfolge der Azubis springt nicht
//    nach jeder Freigabe (bis v10.3.2 tat sie das).
//  - A und R sind Entscheidungen. Mit dem Fokus auf einem Reiter tun sie nichts.
//  - Ohne Blattmodul (Datei blockiert, kein Canvas) laeuft alles weiter.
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

async function starten({ blaetter = true, pfad = '/ausbilder/?demo', lang = 'de', schmal = false } = {}) {
    const s = {};
    const dom = new JSDOM(SEITE.replace('<html lang="de"', '<html lang="' + lang + '"'), {
        url: 'http://localhost' + pfad, runScripts: 'outside-only', pretendToBeVisual: true
    });
    const w = dom.window, doc = w.document;
    w.Element.prototype.scrollIntoView = function () {};
    w.scrollTo = function () {};
    s.breite = mobil => { schmal = mobil; w.dispatchEvent(new w.Event('resize')); };
    w.matchMedia = q => ({ matches: schmal && q.includes('max-width'), addEventListener() {}, addListener() {} });
    w.Element.prototype.getBoundingClientRect = function () { return { left: 0, right: 900, top: 0, bottom: 200, width: 900, height: 200 }; };
    // Attrappe des Blattmoduls: ein Blatt ist 10 px breit und beginnt bei x = 100.
    const rufe = { setzen: [], aktiv: [], weg: 0 };
    if (blaetter) w.AusbilderBlaetter = { reihe(el) {
        const wo = el.parentNode.getAttribute('data-reihe');
        return {
            setzen(wochen, sanft) { rufe.setzen.push({ wo, wochen, sanft }); }, aktiv(i) { rufe.aktiv.push(i); }, zeigen() {},
            treffer(x) { return Math.floor((x - 100) / 10); }, ort(i) { return { ziel: 100 + i * 10, y: 0, b: 10, h: 100 }; },
            neuMessen() {}, neueFarben() {}, weg() { rufe.weg++; }
        };
    } };
    s.heft = () => rufe.setzen.filter(r => r.wo === 'buehne').at(-1).wochen;
    s.staende = () => s.heft().filter(Boolean).map(x => x.st);
    s.blattKlick = i => doc.querySelector('#abbReihe').dispatchEvent(new w.MouseEvent('click', { bubbles: true, clientX: 105 + i * 10 }));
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
    ok('das Heft auf der Buehne gehoert zur offenen Woche', s.$('.abb-wer').textContent === s.$('.abq-d-wer').textContent, s.$('.abb-wer').textContent);
    ok('Reihenfolge der Namen = Reihenfolge der Liste',
        s.$$('.abb-name span:first-child').map(e => e.textContent).join() === s.$$('.abq-gruppe .abq-wer').map(e => e.textContent).join());
    const heft = s.heft(), offen = heft.filter(x => x && x.st === 'open');
    ok('genau die offenen Wochen dieses Azubis ragen heraus', offen.length === 3 && s.$('.abb-text').textContent.startsWith('3 zu prüfen'), offen.length + ' / ' + s.$('.abb-text').textContent);
    ok('die offene Woche ist das aktive Blatt', heft[s.rufe.aktiv.at(-1)].ids.map(String).includes(s.$('.abq-detail').dataset.bid));
    const erste = heft.findIndex(Boolean), luecken = heft.filter(x => x && x.st === 'luecke').length;
    ok('keine Luecke vor der ersten Woche', heft[erste].st !== 'luecke' && heft.slice(0, erste).every(x => x === null));
    ok('Gegenprobe: es gibt ueberhaupt Luecken', luecken > 0);
    ok('die laufende Woche fehlt nie', !heft.at(-1) || heft.at(-1).st !== 'luecke');
    ok('Zahl der Luecken im Text = Luecken im Heft', +(s.$('.abb-text').textContent.match(/(\d+) fehl/) || [0, 0])[1] === luecken, luecken);
    const wo = heft.lastIndexOf(offen.at(-1));
    s.blattKlick(wo);
    ok('Klick auf ein Blatt oeffnet genau diese Woche', heft[wo].ids.map(String).includes(s.$('.abq-detail').dataset.bid) && s.rufe.aktiv.at(-1) === wo);

    klick(s, s.$('.abb-name[data-ai="1"]'));
    ok('Name filtert auf den Azubi', s.$$('.abq-gruppe').length === 1 && s.$('.abb-name[data-ai="1"]').getAttribute('aria-pressed') === 'true');
    ok('… und sein Heft liegt auf der Buehne', s.$('.abb-wer').textContent === s.$('.abq-gruppe .abq-wer').textContent);
    klick(s, s.$('.abb-name[data-ai="1"]'));
    ok('noch ein Klick zeigt wieder alle', s.$$('.abq-gruppe').length === 3);

    // Anna hat mehrere offene Wochen: nach der ersten kommt ihre naechste, nicht Jonas.
    const namen = () => s.$$('.abq-gruppe .abq-wer').map(e => e.textContent).join();
    klick(s, s.$('.abq-open'));
    const davor = namen(), wer = s.$('.abq-d-wer').textContent, bid = s.$('.abq-detail').dataset.bid;
    taste(s, s.doc.body, 'a');
    await warte(30);
    ok('Abzeichnen haelt nicht auf: die naechste Woche liegt sofort da', s.$('.abq-detail').dataset.bid !== bid);
    ok('… vom selben Azubi, und die Liste springt nicht um', s.$('.abq-d-wer').textContent === wer && namen() === davor, namen());
    ok('das Heft zeigt die Woche als abgezeichnet', s.heft().find(x => x && x.ids && x.ids.map(String).includes(bid)).st === 'approved');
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
    klick(s, s.$('.abb-name[data-ai="1"]'));
    ok('Azubi-Filter: ausgeblendete Wochen sind abgewaehlt', s.$('#abqSammel').hidden === true);
    klick(s, s.$('[data-ansicht="azubis"]')); klick(s, s.$('[data-ansicht="pruefen"]'));
    klick(s, s.$('.abb-name[data-ai="1"]'));
    ok('… und tauchen beim Zurueckwechseln nicht wieder auf', s.$('#abqSammel').hidden === true && s.$$('.abq-row').length === offenVorher);

    ankreuzen(s, s.$$('.abq-check input')[0]);
    const suche = s.$('#abqSuche'); suche.value = 'Jonas'; suche.dispatchEvent(new s.w.Event('input', { bubbles: true }));
    await warte(400);
    ok('Suche waehlt Ausgeblendetes ebenfalls ab', s.$('#abqSammel').hidden === true);
    suche.value = ''; suche.dispatchEvent(new s.w.Event('input', { bubbles: true }));
    await warte(400);

    [0, 1].forEach(i => ankreuzen(s, s.$$('.abq-check input')[i]));   // je neu holen: die Liste zeichnet nach jedem Haken neu
    klick(s, s.$('[data-q="sel-ok"]'));
    await warte(1500);
    ok('Gegenprobe: sichtbar Gewaehltes wird abgezeichnet', s.$$('.abq-row').length === offenVorher - 2, s.$$('.abq-row').length);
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
    ok('ohne Buehne gibt die Blattreihe ihre Leinwand frei', s.rufe.weg > 0 && !s.$('#abBuehne'));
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
    ok('1 Azubi ohne Woche: ehrlicher Satz, keine Luecke', s.$('.abb-satz').textContent === 'Noch keine Woche eingereicht.' && !s.staende().includes('luecke'));

    const viele = Array.from({ length: 15 }, (_, i) => Object.assign({}, basis.azubis[i % 3], { userId: 'v' + i, name: 'Azubi Nr' + i,
        berichte: basis.azubis[i % 3].berichte.map(b => Object.assign({}, b, { id: 'v' + i + '_' + b.id })) }));
    h.setDaten(kopie(viele)); h.renderKonto();
    ok('15 Azubis: Auswahlfeld statt Namensreihe', !s.$('.abb-name') && s.$('#abqAzubi').options.length === 16, s.$('#abqAzubi')?.options.length);
    const wahl = s.$('#abqAzubi'); wahl.value = '4'; wahl.dispatchEvent(new s.w.Event('change', { bubbles: true }));
    ok('… und es filtert Liste und Buehne', s.$$('.abq-gruppe').length === 1 && s.$('.abb-wer').textContent === 'Azubi Nr4', s.$('.abb-wer').textContent);
    const zurueck = s.$('#abqAzubi'); zurueck.value = ''; zurueck.dispatchEvent(new s.w.Event('change', { bubbles: true }));

    const boese = '<img src=x onerror=alert(1)>"';
    h.setDaten(Object.assign(kopie([Object.assign({}, basis.azubis[0], { name: boese })]), { betrieb: boese })); h.renderKonto();
    ok('Name und Betrieb kommen als Text an, nicht als Element', !s.$('.ab-head img, #abKonto img') && s.$('.abq-gruppe .abq-wer').textContent === boese && s.$('.abb-wer').textContent === boese);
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
        const z = s.staende().filter(x => x !== 'luecke');
        ok('der offene Bericht gewinnt gegen den zurueckgegebenen', z.length === 1 && z[0] === 'open', z.join());
    }
    s.blattKlick(s.heft().findIndex(x => x && x.st === 'open'));
    ok('Klick auf die Woche zeigt BEIDE Berichte', s.$$('.abq-row').length === 2, s.$$('.abq-row').length);

    // Dieselbe Kalenderwoche ein Jahr frueher gehoert nicht dazu
    const jahrZurueck = iso => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - 364); return d.toLocaleDateString('sv'); };
    const alt = Object.assign({}, offen, { id: 'vorjahr', datum_von: jahrZurueck(offen.datum_von), datum_bis: jahrZurueck(offen.datum_bis) });
    h.setDaten(Object.assign({}, basis, { azubis: [Object.assign({}, az, { berichte: [offen, zurueck, alt] })] })); h.renderKonto();
    s.blattKlick(s.heft().map(x => x && x.st).lastIndexOf('open'));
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
    ok('Einladen und Konto haben schmal einen Namen', !!s.$('.abk-einladen').getAttribute('aria-label') && !!s.$('#abkMenueKnopf').getAttribute('aria-label'));
    klick(s, s.$('#abkR-azubis'));
    klick(s, s.$('[data-q="az-offen"]'));
    const az = s.$('#abqAzubi');
    ok('schmal ist der Azubi-Filter sichtbar ausgewählt', az.value !== '' && s.$$('.abq-gruppe').length === 1);
    az.value = ''; az.dispatchEvent(new s.w.Event('change', { bubbles: true }));
    ok('alle Azubis wieder erreichbar', s.$$('.abq-row').length === vorher);
    taste(s, s.doc.body, 'a');
    await warte(1200);
    ok('Liste offen: A zeichnet die unsichtbare Woche nicht ab', s.$$('.abq-row').length === vorher, s.$$('.abq-row').length);

    klick(s, s.$('.abq-open'));
    taste(s, s.doc.body, 'x');
    klick(s, s.$('[data-q="liste"]'));
    ok('X in der Handywoche wählt nichts unsichtbar aus', s.$('#abqSammel').hidden);
    klick(s, s.$('[data-q="waehlen"]'));
    ankreuzen(s, s.$$('.abq-check input')[0]);
    klick(s, s.$$('.abq-open')[1]);
    ok('Gegenprobe: Woche offen, Auswahl noch da', s.doc.body.classList.contains('ist-woche') && s.$('.abq-sammel-n').textContent === '1 Woche ausgewählt');
    klick(s, s.$('[data-q="sel-ok"]'));
    await warte(1200);
    ok('in der offenen Woche wird keine andere mit abgezeichnet', s.$$('.abq-row').length === vorher, s.$$('.abq-row').length);
    ok('… die Leiste dazu ist per CSS weg', lies('Assets/css/ausbilder-pult.css').includes('body.ist-woche .abq-sammel { display: none; }'));
    klick(s, s.$('[data-q="liste"]'));
    klick(s, s.$('[data-q="waehlen"]'));
    klick(s, s.$('.abq-open'));

    taste(s, s.doc.body, 'a');
    await warte(1200);
    ok('Gegenprobe: in der offenen Woche entscheidet A', s.$$('.abq-row').length === vorher - 1, s.$$('.abq-row').length);
    ok('schmal zeichnet nur der Azubi-Reiter Blattreihen', s.rufe.setzen.length === 3 && s.rufe.setzen.every(r => r.wo !== 'buehne'));
    klick(s, s.$('[data-q="liste"]'));

    // Kaestchen gibt es am Handy erst auf Wunsch, sonst trifft der Daumen beim Oeffnen den Haken.
    ok('Auswaehlen ist aus, bis man es will', !s.$('#abqListe').classList.contains('ist-waehlen'));
    klick(s, s.$('[data-q="waehlen"]'));
    ankreuzen(s, s.$('.abq-check input'));
    ok('„Mehrere auswählen“ schaltet die Kaestchen ein', s.$('#abqListe').classList.contains('ist-waehlen') && s.$('#abqSammel').hidden === false);
    klick(s, s.$('[data-q="waehlen"]'));
    ok('„Fertig“ hebt die Auswahl auf', !s.$('#abqListe').classList.contains('ist-waehlen') && s.$('#abqSammel').hidden === true);

    klick(s, s.$$('.abq-open')[0]);
    klick(s, s.$('[data-m="team"]'));
    ok('Team aus der offenen Woche: die Reiterleiste kommt zurueck', !s.doc.body.classList.contains('ist-woche') && s.$('#abkR-team').getAttribute('aria-selected') === 'true');
    klick(s, s.$('#abkR-pruefen'));
    s.breite(false);
    ok('nach dem Verbreitern wird die Blattreihe aufgebaut', s.rufe.setzen.some(r => r.wo === 'buehne'));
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
        return s.staende();
    };
    const signiert = { freigabe: { entscheidung: 'approved', erstellt_at: new Date().toISOString() } };

    ok('Gegenprobe: ein einwoechiger Bericht laesst die Folgewoche fehlen', mit({ datum_von: tag(-14), datum_bis: tag(-10) }).join() === 'open,luecke');
    ok('ein Bericht ueber zwei Wochen deckt beide ab', mit({ datum_von: tag(-14), datum_bis: tag(-3) }).join() === 'open,open');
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

// ── 6. Ohne Blattmodul, und auf Englisch ─────────────────────────────
console.log('\n▶ Ohne Blattmodul, Englisch');
{
    const s = await starten({ blaetter: false });
    ok('ohne Blattmodul: Text der Buehne vollstaendig', /zu prüfen/.test(s.$('.abb-text').textContent) && s.$$('.abq-row').length === 6 && s.fehler.length === 0, s.fehler.join());
    s.w.close();
    const e = await starten({ lang: 'en' });
    ok('EN: Satz und Heft uebersetzt', e.$('.abb-satz').textContent === '6 weeks are waiting for you.' && /to review/.test(e.$('.abb-text').textContent));
    const deutsch = /\b(Woche|Wochen|prüfen|fehlen|heute|Azubi|Älteste|gesamt|zuerst)\b/;
    const reste = e.$$('.ab-head, #abBuehne, .abq-liste, .abq-dkopf').map(x => x.textContent).join(' ').match(deutsch);
    ok('EN: kein deutsches Wort im Rahmen', !reste, reste && reste[0]);
    e.w.close();
}

// DOM-Zähler allein erkennen keine doppelte Entscheidung. Die IDs am Schreibaufruf sind maßgeblich.
function speichern(s) {
    const aufrufe = [];
    s.w.BHB2B.freigabeSchreiben = (id, was, note, bericht) => new Promise((fertig, fehler) => {
        aufrufe.push({ id, was, note, bericht, fertig, fehler });
    });
    return aufrufe;
}
{
    const s = await starten(), a = speichern(s);
    const id = s.$('.abq-detail').dataset.bid;
    taste(s, s.doc.body, 'a');
    taste(s, s.doc.body, 'j'); taste(s, s.doc.body, 'k'); taste(s, s.doc.body, 'a');
    ok('A J K A löst genau einen Schreibaufruf für das erste Blatt aus', a.length === 1 && a[0].id === id && a[0].was === 'approved');
    const suche = s.$('#abqSuche');
    suche.focus(); suche.value = 'Jon'; suche.dispatchEvent(new s.w.Event('input', { bubbles: true }));
    const jonas = s.$('.abq-detail').dataset.bid;
    a[0].fertig({}); await warte(0);
    taste(s, s.doc.activeElement, 'a');
    ok('Jon + Antwort + a bleibt in der Suche, ohne Jonas abzuzeichnen',
        id !== jonas && s.$('.abq-detail').dataset.bid === jonas && s.doc.activeElement === s.$('#abqSuche') && a.length === 1);
    s.w.close();
}
{
    const s = await starten(), a = speichern(s);
    taste(s, s.doc.body, 'a'); taste(s, s.doc.body, 'j'); taste(s, s.doc.body, 'j');
    const id = s.$('.abq-detail').dataset.bid;
    taste(s, s.doc.body, 'r');
    s.$('.abk-note').value = 'Bitte korrigieren';
    a[0].fertig({}); await warte(0);
    ok('späte Antwort erhält die neue Rückgabe samt Fokus', s.doc.activeElement === s.$('.abk-note') &&
        s.doc.activeElement.value === 'Bitte korrigieren' && s.$('.abq-detail').dataset.bid === id);
    s.$('[data-k="reject-cancel"]').focus(); taste(s, s.doc.activeElement, 'a');
    ok('A im Rückgabeformular zeichnet nicht ab', a.length === 1);
    klick(s, s.$('[data-k="reject-do"]'));
    ok('Rückgabe gehört zur angezeigten Woche', a.length === 2 && a[1].id === id && a[1].was === 'rejected' && a[1].note === 'Bitte korrigieren');
    s.doc.activeElement.blur(); taste(s, s.doc.body, 'Escape'); taste(s, s.doc.body, 'k');
    a[1].fehler(new Error('Verbindung weg')); await warte(0);
    ok('Fehler bleibt nach dem Blättern sichtbar', s.$('#abqToast').textContent.includes('Verbindung weg') && !s.$('.abq-flug'));
    s.w.close();
}
{
    const s = await starten(), a = speichern(s);
    let flug;
    s.w.Element.prototype.animate = function () { return flug = {}; };
    taste(s, s.doc.body, 'a');
    a[0].fertig({}); await warte(0);
    const doppelt = () => s.$('[data-k="approve"]').dispatchEvent(new s.w.MouseEvent('click', { bubbles: true, detail: 2 }));
    taste(s, s.doc.body, 'a'); doppelt();
    ok('kein Abzeichnen unter der fliegenden Kopie', !!s.$('.abq-flug') && a.length === 1);
    flug.onfinish();
    s.doc.body.dispatchEvent(new s.w.KeyboardEvent('keydown', { bubbles: true, key: 'a', repeat: true }));
    doppelt();
    ok('gehaltene Taste und zweiter Klick bleiben wirkungslos', a.length === 1);
    const id = s.$('.abq-detail').dataset.bid;
    taste(s, s.doc.body, 'a');
    ok('ein neuer Tastendruck erreicht die nächste Woche', a.length === 2 && id !== a[0].id && id === a[1].id);
    s.w.close();
}
{
    const s = await starten(), a = speichern(s);
    const ids = s.$$('.abq-check input').slice(0, 2).map(x => x.dataset.sel);
    for (let i = 0; i < 2; i++) ankreuzen(s, s.$$('.abq-check input')[i]);
    klick(s, s.$('[data-q="sel-ok"]')); taste(s, s.doc.body, 'j'); taste(s, s.doc.body, 'r');
    ok('Sammelfreigabe sperrt die zweite Woche auch nach Navigation', s.$('.abq-detail').dataset.bid === ids[1] && s.$('[data-k="reject"]').disabled);
    a[0].fertig({}); await warte(0);
    ok('nur die beiden gewählten IDs und nur Abzeichnen', a.length === 2 && a.map(x => x.id).join() === ids.join() && a.every(x => x.was === 'approved'));
    a[1].fertig({}); await warte(0);
    ok('Sperre nach Abschluss aufgehoben', !s.$('[data-k="approve"]').disabled);
    s.w.close();
}
{
    const s = await starten(), daten = await s.w.BHB2B.azubiBerichte();
    klick(s, s.$('.abb-name'));
    const name = s.$('.abq-wer').textContent;
    daten.azubis.reverse(); s.w.__abKonto.setDaten(daten);
    ok('neue Reihenfolge verwechselt keine Azubis', name === s.$('.abq-wer').textContent && s.$$('.abq-gruppe').length === 1);
    s.w.close();
}

// Echte Geometrie, nur der Zeichenkontext ist eine Attrappe.
{
    const w = new JSDOM('<div></div>', { runScripts: 'outside-only', pretendToBeVisual: true }).window;
    const host = w.document.querySelector('div');
    let breite = 0, ruhig = true;
    host.getBoundingClientRect = () => ({ width: breite, height: 132 });
    w.matchMedia = () => ({ get matches() { return ruhig; } });
    w.devicePixelRatio = 3;
    const frames = new Set();
    w.requestAnimationFrame = f => { frames.add(f); return f; };
    w.cancelAnimationFrame = f => frames.delete(f);
    w.eval(lies('Assets/js/ausbilder-blaetter.js'));
    w.HTMLCanvasElement.prototype.getContext = () => null;
    ok('ohne Kontext bleibt die HTML-Ansicht verfügbar', !w.AusbilderBlaetter.reihe(host) && !host.firstChild);
    w.HTMLCanvasElement.prototype.getContext = () => new Proxy({
        createLinearGradient() { return { addColorStop() {} }; }
    }, { get: (o, k) => o[k] ?? (() => {}) });
    const reihe = w.AusbilderBlaetter.reihe(host);
    const wochen = Array.from({ length: 156 }, (_, i) => ({ id: i, st: 'open', kw: i % 52 + 1 }));
    reihe.setzen(wochen);
    ok('ohne Breite keine Geometrie und keine Treffer', reihe.ort(155) === null && reihe.treffer(1) === -1);
    breite = 900; reihe.neuMessen();
    ok('DPR 3, 156 Wochen nach dem Einblenden einzeln erreichbar', host.firstChild.width === 2700 && host.firstChild.height === 396 &&
        wochen.every((_, i) => reihe.treffer(reihe.ort(i).x + 0.1) === i));
    reihe.setzen(wochen.slice(0, 12));
    ok('rechts und links vom Heft keine Treffer', reihe.treffer(850) === -1 && reihe.treffer(0) === -1 && reihe.treffer(reihe.ort(11).x + 2) === 11);
    ok('reduzierte Bewegung ohne Animation', frames.size === 0);
    ruhig = false; reihe.aktiv(3);
    ok('Gegenprobe mit Animation', frames.size === 1);
    reihe.weg();
    ok('beim Entfernen auch Animation beendet', !host.firstChild && !frames.size);
    w.close();
}

for (const mehrere of [false, true]) {
    const w = new JSDOM(SEITE, { url: 'http://localhost/ausbilder/#w=test', runScripts: 'outside-only' }).window;
    const el = id => w.document.getElementById(id);
    w.scrollTo = () => {};
    w.Element.prototype.scrollIntoView = () => {};
    const woche = { w: 49, y: 1, da: mehrere ? { monday: 'Werkstatt', sunday: 'Inventur' } : undefined, dh: { saturday: 4 } };
    const codes = [], qr = [];
    w.MWLCodec = {
        decode: async () => ({ v: 1, ws: mehrere ? [woche, { w: 50, a: 'Wochenbericht', dh: { monday: 8 } }] : [woche] }),
        encode: a => new Promise(fertig => codes.push(() => fertig(a.ds[0].s))),
        renderQr: (host, link) => new Promise(fertig => qr.push(() => { host.textContent = link; fertig(); }))
    };
    w.eval([...w.document.scripts].find(s => s.textContent.includes('function demoStarten()')).textContent);
    await warte(0);
    ok('Samstag mit Stunden bleibt ohne Text sichtbar', w.document.querySelector('.ab-day-filled .ab-day-h')?.textContent === '4 h');
    if (mehrere) {
        ok('Stunden und Texte stehen in Wochenreihenfolge', [...w.document.querySelectorAll('.ab-day-name')].map(e => e.textContent).join() === 'Montag,Samstag,Sonntag');
        ok('Einzelstunden verdrängen keinen Wochenbericht', w.document.querySelector('.ab-block-text')?.textContent === 'Wochenbericht');
        w.document.querySelector('[data-decide="approved"]').click();
        ok('Wochenkopf enthält den Status auch ohne Stempel', w.document.querySelector('.ab-wk-head .ab-nur-leser')?.textContent === 'Abgezeichnet');
    } else {
        function senden(knopf) {
            el(knopf).click();
            el('abName').value = 'Test';
            el('abNote').value = 'Bitte korrigieren';
            el('abConfirmBtn').click();
        }
        senden('abApproveBtn'); el('abCancelBtn').click(); senden('abRejectBtn');
        codes[1](); await warte(0); codes[0](); await warte(0);
        ok('abgebrochene Freigabe überschreibt Rückgabe nicht', el('abCode').textContent.endsWith('#fb=rejected') && qr.length === 1);
        qr[0](); await warte(0);
        ok('QR-Code passt zur Rückgabe', el('abQr').textContent === el('abCode').textContent);
        el('abBackBtn').click(); senden('abApproveBtn'); codes[2](); await warte(0);
        ok('kein alter QR-Code neben neuem Link', el('abQr').style.display === 'none' && !el('abQr').textContent && el('abCode').textContent.endsWith('#fb=approved'));
        el('abBackBtn').click(); senden('abRejectBtn'); codes[3](); await warte(0);
        qr[2](); await warte(0); qr[1](); await warte(0);
        ok('verspäteter QR-Code bleibt verworfen', el('abQr').textContent.endsWith('#fb=rejected') && el('abQr').textContent === el('abCode').textContent);
    }
    w.close();
}

console.log('\nausbilder-buehne: ' + pass + ' ok, ' + fail + ' fehlgeschlagen');
process.exit(fail || !pass ? 1 : 0);
