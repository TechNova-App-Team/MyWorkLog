// Prueft die Beta-Werkzeuge am Entwurf des Berichtsheft-Assistenten (02.12.2026):
// Tag-Knoepfe (neu / kopieren / leeren), Feinschliff (Kürzer / Fachlicher /
// Woche kopieren / Rückgängig) und die Sperre nurTage in senden().
//
//   node tools/ais-chat-fein.test.mjs
//
// Festgehalten wird, was dabei schiefgehen kann:
//  - „Dienstag neu“ darf NUR Dienstag aendern, auch wenn das Modell alle fuenf
//    Tage neu schreibt (das tun sie, gemessen im Assistenten).
//  - Schickt das Modell die anderen Tage unveraendert mit, ist das KEIN
//    Verwerfen — sonst haengt senden() jedes Mal „bleibt, wie er war“ an.
//  - Leere Tage bleiben leer (Entscheidung 27.09.2026), auch beim Feinschliff.
//  - Rückgängig stellt genau den Stand vor der letzten Antwort wieder her.
//  - Kopierter Text hat keine **-Zeichen, Unterpunkte bleiben eingerueckt.
import { readFileSync } from 'node:fs';
import { runInContext } from 'node:vm';
import { ladeEngine, pruefrahmen, ohneKommentare } from './berichtsheft-laden.mjs';

const t = pruefrahmen();
const CHAT = readFileSync(new URL('../Assets/js/berichtsheft/ais-chat.js', import.meta.url), 'utf8').split('\r\n').join('\n');
const CSS = readFileSync(new URL('../Assets/css/berichtsheft/ai-chat.css', import.meta.url), 'utf8').split('\r\n').join('\n');

// Modell-Attrappe: antwortet mit dem, was der Test in `naechsteAntwort` legt.
let naechsteAntwort = null;
let aufrufe = 0;
const fetchAttrappe = async () => {
    aufrufe++;
    const text = JSON.stringify(naechsteAntwort);
    const body = { candidates: [{ content: { parts: [{ text }] } }] };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => body, clone() { return this; } };
};

// Seit 06.12.2026 ist der Feinschliff Pass: „Kürzer“, „Fachlicher“, „Tag neu“ nur mit
// MWLPass.frei(). Standard hier MIT Pass (die Gruppen 1–9 pruefen die Funktion selbst),
// Gruppe 10 ohne Pass die Sperre.
function frisch(opts = {}) {
    const mess = [], toasts = [], siegel = [];
    const pass = { frei: opts.ohnePass ? false : true };
    const e = ladeEngine({
        fetchImpl: fetchAttrappe, lang: opts.lang,
        globals: {
            AbortController,
            // bhMess kommt echt aus bh-basis.js und ruft mwlEvent — hier mitschreiben.
            mwlEvent: (name, p) => { if (name === 'berichtsheft') mess.push(p.aktion); },
            showToast: (text, art, aktion) => toasts.push({ text, art, aktion }),
            MWLPass: { frei: () => pass.frei, oeffnen: (name) => { siegel.push(name); } },
        },
    });
    runInContext(CHAT, e.sandbox, { filename: 'ais-chat.js' });
    e.AIStudio.init();
    e.sandbox.getWeekNumber = () => 49;
    e.AIStudio.konfigSetzen({ beruf: 'sysadmin', lehrjahr: 2, umfang: 'ausfuehrlich', form: 'stichpunkte' });
    return { e, A: e.sandbox.AISChat, I: e.sandbox.AISChat._intern, mess, toasts, siegel, pass };
}
const woche = (I, tage) => I.entwurfLesen({ kw: 49, tage });
const VOLL = [
    { index: 0, entries: ['Netzwerk im Betrieb **eingerichtet**', '- Switches konfiguriert'] },
    { index: 1, entries: ['VLANs angelegt'] },
    { index: 2, entries: ['Verkabelung geprüft'] },
    { index: 3, isSchoolDay: true, schoolTopic: 'Mathe, LF5', entries: ['Subnetting geübt'] },
    { index: 4, entries: ['Kundensupport am Telefon'] },
];

// ── 1. Zusammenführen: Verwerfen nur bei echter Änderung ──────────────────
t.gruppe('Zusammenführen mit Sperre');
{
    const { I } = frisch();
    const alt = woche(I, VOLL);
    const echo = alt.tage.map(x => ({ day: x.name, entries: x.entries.slice(), schule: x.isSchoolDay, thema: x.schoolTopic, status: '' }));
    echo[1].entries = ['VLANs für Verwaltung und Gäste angelegt'];
    const z = I.entwurfZusammenfuehren(alt, echo, 'stichpunkte', [1]);
    t.ok(z.geaendert.join() === '1', 'nur Dienstag geändert', z.geaendert.join());
    t.ok(z.verworfen.length === 0, 'unverändert mitgeschickte Tage gelten NICHT als verworfen', z.verworfen.join());
    t.ok(z.entwurf.tage[1].entries[0].startsWith('VLANs für'), 'Gegenprobe: Dienstag hat den neuen Text');

    echo[0].entries = ['Etwas ganz anderes erfunden'];
    const z2 = I.entwurfZusammenfuehren(alt, echo, 'stichpunkte', [1]);
    t.ok(z2.verworfen.join() === '0', 'Montag wirklich geändert → verworfen gemeldet', z2.verworfen.join());
    t.ok(z2.entwurf.tage[0].entries[0] === 'Netzwerk im Betrieb **eingerichtet**', 'Montag bleibt wie er war');
    t.ok(alt.tage[1].entries[0] === 'VLANs angelegt', 'der alte Entwurf selbst wird nicht verändert (Kopie)');

    // Der Fall vom 01.12.2026 bleibt erhalten: gesperrte LEERE Tage, die das Modell füllt.
    const leer = woche(I, [{ index: 2, isSchoolDay: true, entries: ['Schule'] }]);
    const z3 = I.entwurfZusammenfuehren(leer, [{ day: 'Montag', entries: ['Standardsachen'] }, { day: 'Mittwoch', entries: ['Schule'], schule: true }], 'stichpunkte', [2]);
    t.ok(z3.verworfen.join() === '0', 'gefüllter leerer Tag außerhalb der Sperre wird weiter gemeldet', z3.verworfen.join());
}

// ── 2. Feinschliff-Reihe ──────────────────────────────────────────────────
t.gruppe('Feinschliff unter dem Entwurf');
{
    const { I, e } = frisch();
    I.setzeEntwurf(woche(I, VOLL));
    const h = I.feinHTML();
    t.ok(h.includes('AISChat.kuerzer()') && h.includes('AISChat.fachlicher()') && h.includes('AISChat.wocheKopieren()'), 'volle Woche: Kürzer, Fachlicher, Woche kopieren');
    t.ok(h.includes('class="aic-beta">Beta<'), 'mit Pass als Beta markiert');
    t.ok(!h.includes('rueckgaengig()'), 'ohne vorherigen Stand kein Rückgängig');
    t.ok(I.schnellHTML() === '', 'schnellHTML bleibt bei voller, ausführlicher Woche leer (alter Vertrag)');
    e.AIStudio.konfigSetzen({ umfang: 'kurz' });
    t.ok(!I.feinHTML().includes('kuerzer()'), 'Umfang kurz: kein „Kürzer“');
    e.AIStudio.konfigSetzen({ umfang: 'mittel' });
    t.ok(I.feinHTML().includes('kuerzer()'), 'Gegenprobe: Umfang mittel zeigt „Kürzer“');
    I.setzeEntwurf(I.leererEntwurf());
    t.ok(I.feinHTML() === '', 'leerer Entwurf: keine Feinschliff-Reihe');
    I.setzeEntwurf(woche(I, [{ index: 1, dayStatus: 'krank' }]));
    const nurKrank = I.feinHTML();
    t.ok(!nurKrank.includes('kuerzer()') && nurKrank.includes('wocheKopieren()'), 'nur ein Kranktag: nichts umzuformulieren, Kopieren geht');
}

// ── 3. Tag-Knöpfe in der Karte ────────────────────────────────────────────
t.gruppe('Tag-Knöpfe am Entwurf');
{
    const { I } = frisch();
    I.setzeEntwurf(woche(I, [VOLL[0], VOLL[3]]));
    const h = I.entwurfHTML();
    const neu = [...h.matchAll(/AISChat\.tagNeu\((\d)\)/g)].map(m => +m[1]);
    t.ok(neu.join() === '0,3', 'Knöpfe nur an Tagen mit Inhalt (Mo, Do)', neu.join());
    t.ok(neu.length > 0, 'Gegenprobe: es gibt überhaupt Tag-Knöpfe');
    t.ok(/AISChat\.tagKopieren\(0\)/.test(h) && /AISChat\.tagLeeren\(3\)/.test(h), 'Kopieren und Leeren je Tag');
    t.ok(/aria-label="Montag neu schreiben"/.test(h), 'jeder Knopf hat eine Beschriftung (nur Symbol sichtbar)');
    t.ok(!/is-ein/.test(h), 'ohne frische Antwort kein Einblenden');
    // Wochen aus dem Verlauf sind fest: keine Tag-Knöpfe dort
    const verlauf = ohneKommentare(CHAT).split('function wocheHTML')[1].split('\nfunction ')[0];
    t.ok(!verlauf.includes('aktionen'), 'Verlaufswochen bekommen keine Tag-Knöpfe');
    t.ok(/tagNeu, tagKopieren, tagLeeren, wocheKopieren, rueckgaengig, kuerzer, fachlicher,/.test(CHAT), 'alle Knöpfe sind öffentlich (onclick ruft AISChat.*)');
}

// ── 4. Kopiertext ─────────────────────────────────────────────────────────
t.gruppe('Kopiertext');
{
    const { I } = frisch();
    const w = woche(I, VOLL.concat([]));
    w.tage[4] = { index: 4, name: 'Freitag', entries: [], isSchoolDay: false, schoolTopic: '', dayStatus: 'krank' };
    const mo = I.tagAlsText(w.tage[0]);
    t.ok(mo === 'Montag\n- Netzwerk im Betrieb eingerichtet\n   - Switches konfiguriert', 'Montag: ohne **, Unterpunkt eingerückt', JSON.stringify(mo));
    t.ok(I.tagAlsText(w.tage[3]).startsWith('Donnerstag (Schule: Mathe, LF5)\n- Subnetting'), 'Schultag mit Thema', I.tagAlsText(w.tage[3]));
    t.ok(I.tagAlsText(w.tage[4]) === 'Freitag\nKrank', 'Status-Tag', I.tagAlsText(w.tage[4]));
    const ganz = I.wocheAlsText(w);
    t.ok(ganz.startsWith('KW 49\n\nMontag') && ganz.split('\n\n').length === 6, 'Woche: KW + fünf Blöcke', JSON.stringify(ganz.slice(0, 40)));
    t.ok(!ganz.includes('**'), 'kein Markdown im Kopiertext');
    t.ok(ganz.includes('eingerichtet'), 'Gegenprobe: der Text ist überhaupt da');
}

// ── 5. senden() mit nurTage: „Dienstag neu“ ändert nur Dienstag ───────────
t.gruppe('Tag neu schreiben über das Modell');
{
    const { I, A, mess } = frisch();
    I.setzeEntwurf(woche(I, VOLL));
    // Das Modell schreibt ALLE Tage um (so tun sie es) und behauptet es auch.
    naechsteAntwort = {
        antwort: 'Ich habe die Woche neu formuliert.', einstellungen: {},
        days: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'].map((d, i) => ({ day: d, entries: ['Neu ' + i], schule: i === 3, thema: '', status: '' })),
    };
    const vor = aufrufe;
    await A.tagNeu(1);
    const g = I.gespraech();
    t.ok(aufrufe === vor + 1, 'genau ein Modellaufruf');
    t.ok(g.entwurf.tage[1].entries[0] === 'Neu 1', 'Dienstag ist neu');
    t.ok(g.entwurf.tage[0].entries[0] === 'Netzwerk im Betrieb **eingerichtet**' && g.entwurf.tage[4].entries[0] === 'Kundensupport am Telefon', 'Montag und Freitag unverändert');
    const nutzer = g.nachrichten.filter(n => n.rolle === 'nutzer').pop();
    t.ok(nutzer && nutzer.text.startsWith('Dienstag bitte neu formulieren'), 'die Bitte steht sichtbar im Gespräch', nutzer && nutzer.text);
    const antwort = g.nachrichten[g.nachrichten.length - 1].text;
    t.ok(antwort.includes('Geändert habe ich nur, worum du gebeten hast') && antwort.includes('bleiben, wie sie waren'), 'Antwort stellt die Sperre richtig', antwort);
    t.ok(!antwort.includes('noch leer'), 'nicht der „noch leer“-Satz (die Tage hatten Text)');
    t.ok(mess.includes('assistent_tag_neu') && mess.includes('assistent_tage_verworfen'), 'Messpunkte: Knopf + Verwerfen');
    t.ok(I.vorStand() && I.vorStand().tage[1].entries[0] === 'VLANs angelegt', 'vorheriger Stand gemerkt');
    t.ok(I.feinHTML().includes('AISChat.rueckgaengig()'), 'jetzt mit Rückgängig');

    A.rueckgaengig();
    t.ok(I.gespraech().entwurf.tage[1].entries[0] === 'VLANs angelegt', 'Rückgängig: Dienstag wieder wie vorher');
    t.ok(I.vorStand() === null && !I.feinHTML().includes('rueckgaengig()'), 'nur ein Schritt: danach kein Rückgängig mehr');

    // Antwort, die nur Dienstag ändert: kein Zusatzsatz
    naechsteAntwort = { antwort: 'Dienstag ist neu formuliert.', einstellungen: {}, days: [{ day: 'Dienstag', entries: ['VLANs sauber getrennt'], schule: false, thema: '', status: '' }] };
    await A.tagNeu(1);
    const a2 = I.gespraech().nachrichten[I.gespraech().nachrichten.length - 1].text;
    t.ok(a2 === 'Dienstag ist neu formuliert.', 'nichts verworfen → Antwort unverändert', a2);

    // Leerer Tag: kein Aufruf
    I.setzeEntwurf(woche(I, [VOLL[0]]));
    const vor2 = aufrufe;
    await A.tagNeu(2);
    t.ok(aufrufe === vor2, 'leerer Tag: kein Modellaufruf');
}

// ── 6. Feinschliff schickt nur gefüllte Tage frei ─────────────────────────
t.gruppe('Feinschliff lässt leere Tage leer');
{
    const { I, A } = frisch();
    I.setzeEntwurf(woche(I, [VOLL[0], VOLL[1]]));
    naechsteAntwort = {
        antwort: 'Kürzer.', einstellungen: {},
        days: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'].map((d, i) => ({ day: d, entries: ['Kurz ' + i], schule: false, thema: '', status: '' })),
    };
    await A.kuerzer();
    const tage = I.gespraech().entwurf.tage;
    t.ok(tage[0].entries[0] === 'Kurz 0' && tage[1].entries[0] === 'Kurz 1', 'gefüllte Tage geändert');
    t.ok(!tage[2].entries.length && !tage[3].entries.length && !tage[4].entries.length, 'leere Tage bleiben leer, obwohl das Modell sie füllte');
}

// ── 7. Leeren mit Rückgängig ─────────────────────────────────────────────
t.gruppe('Tag leeren');
{
    const { I, A, toasts } = frisch();
    I.setzeEntwurf(woche(I, VOLL));
    A.tagLeeren(2);
    t.ok(!I.gespraech().entwurf.tage[2].entries.length, 'Mittwoch geleert');
    t.ok(I.gespraech().entwurf.tage[1].entries.length === 1, 'Gegenprobe: Dienstag unberührt');
    const toast = toasts.pop();
    t.ok(toast && toast.aktion && typeof toast.aktion.onClick === 'function', 'Hinweis mit Rückgängig');
    toast.aktion.onClick();
    t.ok(I.gespraech().entwurf.tage[2].entries[0] === 'Verkabelung geprüft', 'Rückgängig aus dem Hinweis stellt Mittwoch wieder her');
}

// ── 8. Englisch ──────────────────────────────────────────────────────────
t.gruppe('Englisch');
{
    const { I } = frisch({ lang: 'en' });
    I.setzeEntwurf(woche(I, VOLL));
    const h = I.feinHTML() + I.entwurfHTML();
    t.ok(h.includes('>Polish<') && h.includes('More technical') && h.includes('Copy week') && h.includes('aria-label="Rewrite Monday"'), 'Feinschliff und Tag-Knöpfe auf Englisch');
    t.ok(!/Feinschliff|Fachlicher|neu schreiben|kopieren/.test(h.replace(/aria-label="[^"]*"/g, (a) => a.includes('Rewrite') || a.includes('Copy') || a.includes('Clear') || a.includes('Polish') || a.includes('Week draft') ? '' : a)), 'keine deutschen Beschriftungen');
}

// ── 10. Ohne Pass: Modell-Knöpfe zeigen das Pass-Blatt, der Rest bleibt frei ──
t.gruppe('Ohne Pass');
{
    const { I, A, siegel, mess, pass } = frisch({ ohnePass: true });
    I.setzeEntwurf(woche(I, VOLL));
    const h = I.feinHTML();
    t.ok(h.includes('class="aic-beta">Pass<') && !h.includes('>Beta<'), 'Etikett „Pass“ statt „Beta“');
    t.ok(h.includes('AISChat.kuerzer()') && h.includes('AISChat.wocheKopieren()'), 'Knöpfe bleiben sichtbar (Klick zeigt das Blatt)');
    const vor = aufrufe;
    naechsteAntwort = { antwort: 'x', einstellungen: {}, days: [] };
    await A.kuerzer();
    await A.fachlicher();
    await A.tagNeu(1);
    t.ok(aufrufe === vor, 'kein Modellaufruf ohne Pass', String(aufrufe - vor));
    t.ok(siegel.join() === 'feinschliff,feinschliff,feinschliff', 'jeder Klick öffnet das Pass-Blatt „feinschliff“', siegel.join());
    t.ok(!mess.includes('assistent_fein_kuerzer') && !mess.includes('assistent_tag_neu'), 'kein Nutzungs-Messpunkt für einen gesperrten Klick');
    t.ok(I.gespraech().entwurf.tage[1].entries[0] === 'VLANs angelegt', 'Entwurf unverändert');
    // Frei bleibt: Leeren (lokal) und Rückgängig
    A.tagLeeren(2);
    t.ok(!I.gespraech().entwurf.tage[2].entries.length, 'Leeren geht ohne Pass');
    A.rueckgaengig();
    t.ok(I.gespraech().entwurf.tage[2].entries[0] === 'Verkabelung geprüft', 'Rückgängig geht ohne Pass');
    // Gegenprobe: derselbe Aufbau mit Pass ruft das Modell
    pass.frei = true;
    naechsteAntwort = { antwort: 'Dienstag ist neu formuliert.', einstellungen: {}, days: [{ day: 'Dienstag', entries: ['VLANs sauber getrennt'], schule: false, thema: '', status: '' }] };
    await A.tagNeu(1);
    t.ok(aufrufe === vor + 1 && siegel.length === 3, 'Gegenprobe: mit Pass genau ein Modellaufruf, kein Blatt');
    const quelle = readFileSync(new URL('../Assets/js/berichtsheft/bh-siegel.js', import.meta.url), 'utf8');
    t.ok(/\bfeinschliff:\s*\{/.test(quelle), 'das Pass-Blatt kennt „feinschliff“ (sonst zeigt BHSiegel.zeigen nichts)');
}

// ── 9. CSS: Einblenden respektiert reduzierte Bewegung, Knöpfe haben Regeln ──
t.gruppe('CSS');
{
    const klassen = ['aic-tag-akt', 'aic-tag-k', 'aic-fein', 'aic-fein-k', 'aic-fein-t', 'aic-beta'];
    const fehlt = klassen.filter(k => !new RegExp('\\.' + k + '\\s*\\{').test(CSS));
    t.ok(fehlt.length === 0, 'jede neue Klasse hat eine Regel', fehlt.join());
    t.ok(/\.aic-tag\.is-ein\s*\{[^}]*animation:/.test(CSS), 'Einblenden ist definiert');
    const reduziert = CSS.split('@media (prefers-reduced-motion: reduce)').slice(1).join('');
    t.ok(/\.aic-tag\.is-ein\s*\{\s*animation:\s*none/.test(reduziert), 'reduzierte Bewegung: kein Einblenden');
    t.ok(/@media \(hover: none\)[^@]*\.aic-tag-k\s*\{[^}]*width:\s*36px/.test(CSS), 'Touch: 36-px-Fingerziel');
}

t.abschluss('ais-chat-fein');
