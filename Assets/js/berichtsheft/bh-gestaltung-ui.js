// ═══ BH GESTALTUNG UI MODULE ═══
// Das Blatt "Gestalten": Regler fuer alles, was bh-gestaltung.js haelt. Es liegt NEBEN der Seite
// (breit rechts, schmal unten) und nie darueber mit Schleier: jede Wahl soll sofort zu sehen sein.
// Breit wird die Seite dafuer verkleinert statt schmaler gemacht, sie bricht also genauso um wie
// nachher ohne Blatt (--g-zoom, gestaltung-blatt.css).
//
// Kein Hinweis, kein Popup, keine Einfuehrung — der Knopf steht im Kopf der Seite und des Chats,
// mehr nicht (Auftrag: "offensichtlich, aber ned nervig").
(function () {
    'use strict';

    const G = window.BHGestaltung;
    if (!G) return;
    const T = (de, en) => (typeof L === 'function' ? L(de, en) : de);
    const icon = (n) => '<svg class="icon" aria-hidden="true"><use href="#i-' + n + '"/></svg>';
    const passt = (q) => !!(window.matchMedia && matchMedia(q).matches);
    const ruhig = () => passt('(prefers-reduced-motion: reduce)');
    const breit = () => passt('(min-width: 900px)');
    // Was rollt: breit nur der Inhalt, schmal alles unter dem Kopf (gestaltung-blatt.css).
    const roller = () => breit() ? rumpf : mitte;
    const BLATT_BREITE = 372;   // wie .gb in gestaltung-blatt.css
    const KURVE = 'cubic-bezier(0.32, 0.72, 0, 1)';

    // Kleine Grundrisse: [x, y, breite, hoehe, deckkraft]
    const bild = (...r) => '<svg class="gb-bild" viewBox="0 0 48 32" aria-hidden="true">' + r.map(([x, y, w, h, o]) =>
        '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="1.5" opacity="' + (o || 1) + '"/>').join('') + '</svg>';
    const muster = (k, v, text) => '<span class="gb-mu gb-mu--' + k + '-' + v + '" aria-hidden="true">' + (text || '') + '</span>';

    const TEILE = {
        buehne: ['Diese Woche', 'This week'],
        zahlen: ['Kennzahlen', 'Key figures'],
        freunde: ['Freunde einladen', 'Invite friends'],
        jahr: ['Dein Jahr', 'Your year'],
        wochen: ['Deine Wochen', 'Your weeks'],
        beispiele: ['Beispielwochen', 'Sample weeks'],
        schatten: ['Schatten-Berichtsheft', 'Shadow logbook'],
        fakten: ['So arbeitet der Generator', 'How the generator works']
    };
    const teilName = (id) => T(TEILE[id][0], TEILE[id][1]);
    const LOOK_NAMEN = {
        standard: ['Standard', 'Default'],
        schulheft: ['Schulheft', 'Exercise book'],
        nacht: ['Nachtschicht', 'Night shift'],
        fokus: ['Fokus', 'Focus'],
        akte: ['Akte', 'Case file'],
        werkstatt: ['Werkstatt', 'Workshop']
    };
    const FARBEN = ['#5578a8', '#2f8f9d', '#3f8f6b', '#b58a2b', '#c0603a', '#c2567a', '#7d6bc4', '#7d756d'];
    const PAPIER_ORTE = ['.hf-stapel', '.report-list', '.hf-jahr'];

    // ── Was auf welchem Reiter steht ─────────────────────────────────
    const o = (v, de, en, b) => ({ v, name: T(de, en), bild: b });
    const reiter = {
        seite: () => [
            { art: 'plan', titel: T('Aufbau', 'Layout'), text: T('Zieh die Teile dahin, wo du sie brauchst.', 'Drag the parts to where you need them.') },
            { k: 'buehne', titel: T('Kopf der Seite', 'Top of the page'), orte: ['.hf-buehne'], wahl: [
                o('rechts', 'Heft rechts', 'Book right', bild([4, 9, 18, 5], [4, 17, 13, 2, 0.5], [4, 22, 10, 3], [28, 4, 15, 24, 0.35])),
                o('links', 'Heft links', 'Book left', bild([26, 9, 18, 5], [26, 17, 13, 2, 0.5], [26, 22, 10, 3], [5, 4, 15, 24, 0.35])),
                o('mitte', 'Mittig', 'Centred', bild([12, 3, 24, 4], [17, 9, 14, 2, 0.5], [16, 14, 16, 18, 0.35])),
                o('ohne', 'Ohne Heft', 'No book', bild([4, 11, 26, 5], [4, 19, 15, 2, 0.5]))] },
            { k: 'liste', titel: T('Deine Wochen', 'Your weeks'), orte: ['.hf-wochen'], wahl: [
                o('streifen', 'Streifen', 'Strips', bild([4, 4, 40, 6, 0.5], [4, 13, 40, 6, 0.5], [4, 22, 40, 6, 0.5])),
                o('karten', 'Karten', 'Cards', bild([4, 4, 12, 11, 0.5], [18, 4, 12, 11, 0.5], [32, 4, 12, 11, 0.5], [4, 17, 12, 11, 0.5], [18, 17, 12, 11, 0.5], [32, 17, 12, 11, 0.5])),
                o('kompakt', 'Kompakt', 'Compact', bild([4, 5, 40, 2, 0.6], [4, 10, 40, 2, 0.6], [4, 15, 40, 2, 0.6], [4, 20, 40, 2, 0.6], [4, 25, 40, 2, 0.6]))] },
            { k: 'breite', nurBreit: true, titel: T('Breite der Seite', 'Page width'), wahl: [
                o('schmal', 'Schmal', 'Narrow', bild([15, 4, 18, 24, 0.5])),
                o('normal', 'Normal', 'Normal', bild([9, 4, 30, 24, 0.5])),
                o('breit', 'Breit', 'Wide', bild([2, 4, 44, 24, 0.5]))] },
            // Nur in der installierten App: im Browser-Tab haette die Wahl keine Folge.
            ...(window.mwlInApp && window.mwlAppStart ? [{ art: 'appstart', titel: T('Die App startet mit', 'The app starts with'), wahl: [
                o('zeiterfassung', 'Zeiterfassung', 'Time tracking', bild([5, 16, 7, 11, 0.5], [15, 9, 7, 18, 0.5], [25, 12, 7, 15, 0.5], [35, 5, 7, 22, 0.5])),
                o('berichtsheft', 'Berichtsheft', 'Report book', bild([15, 3, 18, 26, 0.35], [18, 8, 12, 2], [18, 13, 12, 2], [18, 18, 8, 2]))] }] : [])
        ],
        stil: () => [
            { art: 'farbe', titel: T('Farbe', 'Colour') },
            { art: 'hell', titel: T('Helligkeit', 'Brightness'), wahl: [
                o('dark', 'Dunkel', 'Dark', muster('hell', 'dark')), o('light', 'Hell', 'Light', muster('hell', 'light'))] },
            { k: 'tisch', titel: T('Hintergrund', 'Background'), wahl: [
                o('standard', 'Tisch', 'Desk', muster('tisch', 'standard')), o('schlicht', 'Schlicht', 'Plain', muster('tisch', 'schlicht')),
                o('farbig', 'Farbig', 'Coloured', muster('tisch', 'farbig')), o('matte', 'Matte', 'Cutting mat', muster('tisch', 'matte'))] },
            { k: 'schrift', titel: T('Schrift', 'Typeface'), wahl: [
                o('heft', 'Heft', 'Book', muster('schrift', 'heft', 'Aa')), o('buch', 'Serifen', 'Serif', muster('schrift', 'buch', 'Aa')),
                o('maschine', 'Maschine', 'Mono', muster('schrift', 'maschine', 'Aa')), o('hand', 'Hand', 'Hand', muster('schrift', 'hand', 'Aa')),
                o('schlicht', 'System', 'System', muster('schrift', 'schlicht', 'Aa'))] },
            { k: 'groesse', titel: T('Schriftgröße', 'Text size'), wahl: [
                o('klein', 'Klein', 'Small', muster('groesse', 'klein', 'A')), o('normal', 'Normal', 'Normal', muster('groesse', 'normal', 'A')), o('gross', 'Groß', 'Large', muster('groesse', 'gross', 'A'))] },
            { k: 'form', titel: T('Ecken', 'Corners'), wahl: [
                o('rund', 'Rund', 'Round', muster('form', 'rund')), o('weich', 'Weich', 'Soft', muster('form', 'weich')), o('kantig', 'Kantig', 'Sharp', muster('form', 'kantig'))] },
            { k: 'papier', titel: T('Papier', 'Paper'), orte: PAPIER_ORTE, wahl: [
                o('weiss', 'Weiß', 'White', muster('papier', 'weiss')), o('grau', 'Recycling', 'Recycled', muster('papier', 'grau')),
                o('farbig', 'Farbig', 'Coloured', muster('papier', 'farbig')), o('nacht', 'Nacht', 'Night', muster('papier', 'nacht'))] },
            { k: 'lineatur', titel: T('Linien', 'Ruling'), orte: PAPIER_ORTE, wahl: [
                o('liniert', 'Liniert', 'Lined', muster('lineatur', 'liniert')), o('kariert', 'Kariert', 'Squared', muster('lineatur', 'kariert')),
                o('punkte', 'Punkte', 'Dotted', muster('lineatur', 'punkte')), o('blanko', 'Blanko', 'Blank', muster('lineatur', 'blanko'))] },
            { k: 'papierschrift', titel: T('Schrift auf dem Papier', 'Writing on the paper'), orte: PAPIER_ORTE, wahl: [
                o('getippt', 'Getippt', 'Typed', muster('papierschrift', 'getippt', T('Kabel', 'Cable'))), o('hand', 'Handschrift', 'Handwritten', muster('papierschrift', 'hand', T('Kabel', 'Cable'))),
                o('maschine', 'Maschine', 'Typewriter', muster('papierschrift', 'maschine', T('Kabel', 'Cable')))] }
        ],
        assistent: () => [
            { art: 'gruss', titel: T('Deine Begrüßung', 'Your greeting') },
            { art: 'licht', titel: T('Polarlicht', 'Northern lights') },
            { k: 'feld', titel: T('Schreibfeld im neuen Chat', 'Input in a new chat'), wahl: [
                o('oben', 'Oben', 'Top', bild([14, 4, 20, 3], [6, 10, 36, 8, 0.45])),
                o('mitte', 'Mitte', 'Middle', bild([14, 8, 20, 3], [6, 14, 36, 8, 0.45])),
                o('unten', 'Unten', 'Bottom', bild([14, 9, 20, 3], [6, 21, 36, 8, 0.45]))] },
            { k: 'chatbreite', nurBreit: true, titel: T('Breite des Chats', 'Chat width'), wahl: [
                o('schmal', 'Schmal', 'Narrow', bild([15, 6, 18, 3], [15, 12, 18, 3, 0.5], [15, 20, 18, 7, 0.45])),
                o('normal', 'Normal', 'Normal', bild([10, 6, 28, 3], [10, 12, 28, 3, 0.5], [10, 20, 28, 7, 0.45])),
                o('breit', 'Breit', 'Wide', bild([3, 6, 42, 3], [3, 12, 42, 3, 0.5], [3, 20, 42, 7, 0.45]))] },
            { k: 'entwurf', titel: T('Dein Entwurf', 'Your draft'),
                text: document.querySelector('.aic-woche') ? '' : T('Zu sehen, sobald der Assistent eine Woche geschrieben hat.', 'Visible once the assistant has written a week.'), wahl: [
                o('karte', 'Karte', 'Card', muster('entwurf', 'karte')), o('blatt', 'Heftblatt', 'Paper sheet', muster('entwurf', 'blatt'))] },
            { art: 'schalter', titel: T('Im neuen Chat zeigen', 'Show in a new chat'), liste: [
                ['untertitel', T('Erklärung unter der Frage', 'Explanation below the question')], ['beispiele', T('Beispiele', 'Examples')],
                ['stil', T('Dein Schreibstil', 'Your writing style')], ['vorwissen', T('Hinweis auf Vorwissen', 'Background knowledge note')]] }
        ]
    };

    let blatt = null, rumpf = null, mitte = null, wache = null, offen = false, jetzt = 'seite', zurueckZu = null, chatWarOffen = false;

    // ── Messung: nur welcher Regler, nie der Inhalt. Je Regler einmal pro Seitenaufruf.
    const gemessen = new Set();
    function messen(name) {
        if (gemessen.has(name) || typeof bhMess !== 'function') return;
        gemessen.add(name);
        bhMess('gestalten_' + name);
    }

    // ── Rueckgaengig ─────────────────────────────────────────────────
    // Hell/Dunkel gehoert der Seite (toggleTheme, bh-ui-helfer.js) und steht nicht in BHGestaltung,
    // soll sich hier aber genauso zuruecknehmen lassen. Deshalb liegt es mit im Stapel.
    const istHell = () => document.documentElement.getAttribute('data-theme') === 'light';
    const hellSetzen = (h) => { if (istHell() !== h && typeof toggleTheme === 'function') toggleTheme(); };
    const stapel = [];
    let zug = '';   // ein Schieberegler liefert Dutzende Werte, soll aber EIN Schritt sein
    function aendern(neu, zugName, hell) {
        const vor = G.stand(), vorHell = istHell();
        G.setzenAlle(neu);
        if (hell !== undefined) hellSetzen(hell);
        if (JSON.stringify(vor) === JSON.stringify(G.stand()) && vorHell === istHell()) return;
        if (!zugName || zug !== zugName) stapel.push({ vor, hell: vorHell });
        if (stapel.length > 40) stapel.shift();
        zug = zugName || '';
        nachziehen();
    }

    // ── Bausteine ────────────────────────────────────────────────────
    const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
    let zaehler = 0;

    function gruppe(g) {
        const id = 'gbT' + (++zaehler);
        const s = el('<section class="gb-gruppe"><h3 class="gb-t" id="' + id + '"></h3></section>');
        s.firstElementChild.textContent = g.titel;
        if (g.text) { const p = el('<p class="gb-text"></p>'); p.textContent = g.text; s.append(p); }
        s.append(...(BAU[g.art || 'wahl'](g, id)));
        return s;
    }
    function wahlFeld(g, id, lesen, setzen) {
        const f = el('<div class="gb-wahl" role="radiogroup" aria-labelledby="' + id + '" data-zahl="' + g.wahl.length + '"></div>');
        g.wahl.forEach(w => {
            const b = el('<button type="button" role="radio" class="gb-opt">' + w.bild + '<span class="gb-opt-n"></span></button>');
            b.lastElementChild.textContent = w.name;
            b.dataset.v = w.v;
            f.append(b);
        });
        const zeigen = () => [...f.children].forEach(b => {
            const an = b.dataset.v === lesen();
            b.setAttribute('aria-checked', String(an));
            b.tabIndex = an ? 0 : -1;
        });
        f.addEventListener('click', (e) => { const b = e.target.closest('.gb-opt'); if (b) setzen(b.dataset.v); });
        f.addEventListener('keydown', (e) => {
            const weg = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
            if (!weg) return;
            e.preventDefault();
            const alle = [...f.children], i = alle.indexOf(document.activeElement);
            const b = alle[(i + weg + alle.length) % alle.length];
            setzen(b.dataset.v);
            b.focus();
        });
        f.nachziehen = zeigen;
        zeigen();
        return f;
    }
    function regler(k, name, von, bis) {
        const [min, max] = G.ZAHL[k];
        const z = el('<label class="gb-regler"><span class="gb-regler-n"></span><input type="range" step="0.05" min="' + min + '" max="' + max + '"><span class="gb-regler-e"><span></span><span></span></span></label>');
        const f = z.querySelector('input'), [a, b] = z.querySelectorAll('.gb-regler-e > span');
        z.firstElementChild.textContent = name;
        a.textContent = von; b.textContent = bis;
        f.addEventListener('input', () => { messen(k); aendern({ [k]: +f.value }, k); });
        f.addEventListener('change', () => { zug = ''; });
        z.nachziehen = () => {
            f.value = G.wert(k); f.disabled = !G.wert('licht');
            f.style.setProperty('--voll', (f.value - min) / (max - min) * 100 + '%');
        };
        z.nachziehen();
        return z;
    }
    function schalter(k, name) {
        const z = el('<label class="gb-schalter"><span></span><input type="checkbox" role="switch"></label>');
        const f = z.lastElementChild;
        z.firstElementChild.textContent = name;
        f.addEventListener('change', () => { messen(k); aendern({ [k]: f.checked }); });
        z.nachziehen = () => { f.checked = G.wert(k); };
        z.nachziehen();
        return z;
    }

    const BAU = {
        wahl: (g, id) => [wahlFeld(g, id, () => G.wert(g.k), (v) => { messen(g.k); aendern({ [g.k]: v }); zeigeOrt(g.orte); })],
        hell: (g, id) => [wahlFeld(g, id, () => istHell() ? 'light' : 'dark', (v) => { messen('hell'); aendern({}, '', v === 'light'); })],
        // Kein Teil der Gestaltung: liegt je Geraet in mwl_app_start und geht nicht ueber den Rueckgaengig-Stapel.
        appstart: (g, id) => {
            const f = wahlFeld(g, id, () => window.mwlAppStart.lesen() || 'zeiterfassung', (v) => {
                if (window.mwlAppStart.setzen(v)) messen('appstart_' + v);
                f.nachziehen();
            });
            return [f];
        },
        farbe: (g, id) => {
            const f = el('<div class="gb-farben" role="radiogroup" aria-labelledby="' + id + '"></div>');
            const app = el('<button type="button" role="radio" class="gb-farbe-app"></button>');
            app.textContent = T('Wie in der App', 'Same as the app');
            app.dataset.v = '';
            f.append(app);
            FARBEN.forEach((h, i) => {
                const b = el('<button type="button" role="radio" class="gb-farbe"></button>');
                b.style.setProperty('--f', h);
                b.dataset.v = h;
                b.setAttribute('aria-label', T('Farbe ' + (i + 1), 'Colour ' + (i + 1)));
                f.append(b);
            });
            const eigen = el('<label class="gb-farbe gb-farbe--eigen"><input type="color">' + icon('plus') + '</label>');
            const feld = eigen.firstElementChild;
            feld.setAttribute('aria-label', T('Eigene Farbe', 'Your own colour'));
            eigen.title = T('Eigene Farbe', 'Your own colour');
            f.append(eigen);
            f.addEventListener('click', (e) => {
                const b = e.target.closest('button');
                if (b) { messen('farbe'); aendern({ farbe: b.dataset.v || null }); }
            });
            feld.addEventListener('input', () => { messen('farbe'); aendern({ farbe: feld.value }, 'farbe'); });
            feld.addEventListener('change', () => { zug = ''; });
            f.nachziehen = () => {
                const v = G.wert('farbe') || '';
                f.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === v)));
                const eigene = !!v && !FARBEN.includes(v);
                eigen.classList.toggle('is-an', eigene);
                eigen.style.setProperty('--f', eigene ? v : 'transparent');
                if (v) feld.value = v;
            };
            f.nachziehen();
            return [f];
        },
        gruss: (g, id) => {
            const f = el('<input type="text" class="gb-feld" aria-labelledby="' + id + '" autocomplete="off">');
            f.maxLength = G.GRUSS_MAX;
            // Die Frage der Seite haengt davon ab, ob Beruf und Lehrjahr schon dastehen (leerHTML in ais-chat.js).
            const frage = G.wert('gruss').trim() ? null : document.querySelector('.aic-leer-t');
            f.placeholder = frage ? frage.textContent : T('Was hast du diese Woche gemacht?', 'What did you do this week?');
            f.addEventListener('input', () => { messen('gruss'); aendern({ gruss: f.value }, 'gruss'); });
            f.addEventListener('change', () => { zug = ''; });
            f.nachziehen = () => { if (document.activeElement !== f) f.value = G.wert('gruss'); };
            f.nachziehen();
            const p = el('<p class="gb-text gb-text--unten"></p>');
            p.textContent = T('Steht groß über einem neuen Chat. Leer lassen für die normale Frage.', 'Shown large above a new chat. Leave empty for the normal question.');
            return [f, p];
        },
        licht: () => [
            schalter('licht', T('Licht hinter dem Schreibfeld', 'Light behind the input')),
            regler('lichtkraft', T('Kraft', 'Strength'), T('leise', 'soft'), T('kräftig', 'strong')),
            regler('tempo', T('Tempo', 'Speed'), T('steht', 'still'), T('schnell', 'fast'))
        ],
        schalter: (g) => g.liste.map(([k, name]) => schalter(k, name)),
        plan: () => planBauen()
    };

    // ── Seitenplan ───────────────────────────────────────────────────
    let plan = null, zieht = null, ansage = null;

    function paarListe(liste) {
        const da = liste.filter(b => b.an), paare = [];
        for (let i = 0; i < da.length - 1; i++) if (da[i].halb && da[i + 1].halb) { paare.push([da[i].id, da[i + 1].id]); i++; }
        return paare;
    }
    // Nach Umzug oder Ausblenden bleiben nur Paare bestehen, die noch nebeneinander liegen. Sonst
    // faende sich ein uebrig gebliebener halber Teil von selbst mit einem fremden Nachbarn zusammen.
    function mitPaaren(neu, paare) {
        const da = neu.filter(b => b.an).map(b => b.id), halb = new Set();
        paare.forEach(([a, b]) => { if (da.includes(a) && da.includes(b) && Math.abs(da.indexOf(a) - da.indexOf(b)) === 1) { halb.add(a); halb.add(b); } });
        return neu.map(b => ({ id: b.id, an: b.an, halb: halb.has(b.id) }));
    }
    function nachbar(liste, id) {
        const da = liste.filter(b => b.an), i = da.findIndex(b => b.id === id);
        return i < 0 ? null : (da[i + 1] || da[i - 1] || null);
    }
    function bloeckeSetzen(neu, ort) {
        messen('aufbau');
        mitGleiten(() => aendern({ bloecke: neu }), () => zeigeBlock(ort));
    }
    function versetzen(id, weg) {
        const l = G.wert('bloecke').slice(), i = l.findIndex(b => b.id === id), j = i + weg;
        if (j < 0 || j >= l.length) return;
        const paare = paarListe(l);
        l.splice(j, 0, l.splice(i, 1)[0]);
        bloeckeSetzen(mitPaaren(l, paare), id);
        ansage.textContent = T(teilName(id) + ', Platz ' + (j + 1) + ' von ' + l.length, teilName(id) + ', position ' + (j + 1) + ' of ' + l.length);
        const g = plan.querySelector('[data-id="' + id + '"] .gb-griff');
        if (g) g.focus();
    }
    function sichtbar(id) {
        const l = G.wert('bloecke');
        bloeckeSetzen(mitPaaren(l.map(b => b.id === id ? { id, an: !b.an, halb: b.halb } : b), paarListe(l)), id);
    }
    function nebeneinander(id) {
        const l = G.wert('bloecke');
        let paare = paarListe(l);
        const p = paare.find(x => x.includes(id));
        if (p) paare = paare.filter(x => x !== p);
        else {
            const n = nachbar(l, id);
            if (!n) return;
            paare = paare.filter(x => !x.includes(n.id)).concat([[id, n.id]]);
        }
        bloeckeSetzen(mitPaaren(l, paare), id);
    }

    function planBauen() {
        plan = el('<ol class="gb-plan"></ol>');
        ansage = el('<p class="gb-ansage" aria-live="polite"></p>');
        plan.addEventListener('click', (e) => {
            const t = e.target.closest('.gb-teil'), k = e.target.closest('button');
            if (!t || !k) return;
            if (k.classList.contains('gb-auge')) sichtbar(t.dataset.id);
            if (k.classList.contains('gb-halb')) nebeneinander(t.dataset.id);
        });
        plan.addEventListener('keydown', (e) => {
            const g = e.target.closest('.gb-griff');
            if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
            e.preventDefault();
            versetzen(g.closest('.gb-teil').dataset.id, e.key === 'ArrowUp' ? -1 : 1);
        });
        plan.addEventListener('pointerdown', ziehStart);
        plan.nachziehen = () => { if (!zieht) planFuellen(); };
        planFuellen();
        return [plan, ansage];
    }
    // Bestehende Zeilen werden weiterbenutzt: ein Neubau naehme dem gedrueckten Knopf den Fokus.
    function planFuellen() {
        const l = G.wert('bloecke'), paare = paarListe(l);
        l.forEach((b) => {
            const fest = G.BLOECKE.find(x => x.id === b.id).fest;
            let t = plan.querySelector('[data-id="' + b.id + '"]');
            if (!t) {
                t = el('<li class="gb-teil"><button type="button" class="gb-griff">' + icon('grip') + '</button><span class="gb-teil-n"></span>' +
                    '<button type="button" class="gb-teil-k gb-halb">' + icon('spalten') + '</button>' +
                    (fest ? '' : '<button type="button" class="gb-teil-k gb-auge"></button>') + '</li>');
                t.dataset.id = b.id;
                t.querySelector('.gb-teil-n').textContent = teilName(b.id);
            }
            const name = teilName(b.id), paar = paare.find(p => p.includes(b.id)), n = nachbar(l, b.id);
            t.classList.toggle('is-aus', !b.an);
            t.classList.toggle('is-halb', !!paar);
            t.querySelector('.gb-griff').setAttribute('aria-label', T(name + ' verschieben (Pfeiltasten)', 'Move ' + name + ' (arrow keys)'));
            const h = t.querySelector('.gb-halb');
            h.hidden = !breit() || !b.an || !n;
            h.setAttribute('aria-pressed', String(!!paar));
            const andere = paar ? teilName(paar.find(x => x !== b.id)) : n ? teilName(n.id) : '';
            h.title = paar ? T('Wieder ganze Breite', 'Back to full width') : T('Neben „' + andere + '“ stellen', 'Place beside “' + andere + '”');
            h.setAttribute('aria-label', name + ': ' + h.title);
            const a = t.querySelector('.gb-auge');
            if (a) {
                const soll = b.an ? 'eye' : 'eye-off';
                if (a.dataset.i !== soll) { a.innerHTML = icon(soll); a.dataset.i = soll; }
                a.setAttribute('aria-pressed', String(b.an));
                a.title = b.an ? T('Ausblenden', 'Hide') : T('Einblenden', 'Show');
                a.setAttribute('aria-label', name + ': ' + a.title);
            }
            plan.append(t);
        });
    }

    // Ziehen: Maus an der ganzen Zeile, Finger nur am Griff (sonst liesse sich das Blatt nicht scrollen).
    // Gemessen wird mit offsetTop/-Left, weil die noch laufenden Rutschbewegungen der anderen Zeilen
    // getBoundingClientRect() verfaelschen und die Reihenfolge dann flattert.
    function ziehStart(e) {
        const t = e.target.closest('.gb-teil');
        if (!t || zieht || e.button) return;
        const griff = e.target.closest('.gb-griff');
        if (!griff && (e.pointerType === 'touch' || e.target.closest('button'))) return;
        zieht = { t, id: e.pointerId, x: e.clientX, y: e.clientY, ox: t.offsetLeft, oy: t.offsetTop, sy: roller().scrollTop, los: false, px: e.clientX, py: e.clientY, raf: 0 };
        plan.setPointerCapture(e.pointerId);
        plan.addEventListener('pointermove', ziehen);
        plan.addEventListener('pointerup', ziehEnde);
        plan.addEventListener('pointercancel', ziehEnde);
    }
    function ziehen(e) {
        const z = zieht;
        if (!z || e.pointerId !== z.id) return;
        z.px = e.clientX; z.py = e.clientY;
        if (!z.los) {
            if (Math.hypot(z.px - z.x, z.py - z.y) < 5) return;
            z.los = true;
            z.t.classList.add('is-zug');
            z.raf = requestAnimationFrame(randRollen);
        }
        ziehLage();
    }
    function ziehLage() {
        const z = zieht, r = plan.getBoundingClientRect();
        const x = z.px - r.left - plan.clientLeft, y = z.py - r.top - plan.clientTop;
        const alle = [...plan.children], i = alle.indexOf(z.t);
        const ziel = alle.find(t => t !== z.t && x >= t.offsetLeft && x <= t.offsetLeft + t.offsetWidth && y >= t.offsetTop && y <= t.offsetTop + t.offsetHeight);
        if (ziel) {
            const j = alle.indexOf(ziel), zeile = Math.abs(ziel.offsetTop - z.t.offsetTop) < 4;
            const mitte = zeile ? ziel.offsetLeft + ziel.offsetWidth / 2 : ziel.offsetTop + ziel.offsetHeight / 2, p = zeile ? x : y;
            if (j < i ? p < mitte : p > mitte) rutschen(() => plan.insertBefore(z.t, j < i ? ziel : ziel.nextSibling), z.t);
        }
        z.t.style.transform = 'translate(' + (z.px - z.x + z.ox - z.t.offsetLeft) + 'px,' + (z.py - z.y + roller().scrollTop - z.sy + z.oy - z.t.offsetTop) + 'px)';
    }
    // Am oberen und unteren Rand rollt das Blatt mit, am Handy passt der Plan nicht ganz hinein.
    function randRollen() {
        const z = zieht;
        if (!z) return;
        const f = roller(), oben = breit() ? f.getBoundingClientRect().top : blatt.querySelector('.gb-reiter').getBoundingClientRect().bottom;
        const v = z.py < oben + 40 ? -7 : z.py > f.getBoundingClientRect().bottom - 40 ? 7 : 0;
        if (v) { const vor = f.scrollTop; f.scrollTop += v; if (f.scrollTop !== vor) ziehLage(); }
        z.raf = requestAnimationFrame(randRollen);
    }
    function ziehEnde() {
        const z = zieht;
        if (!z) return;
        cancelAnimationFrame(z.raf);
        plan.removeEventListener('pointermove', ziehen);
        plan.removeEventListener('pointerup', ziehEnde);
        plan.removeEventListener('pointercancel', ziehEnde);
        const von = z.t.style.transform;
        z.t.style.transform = '';
        z.t.classList.remove('is-zug');
        zieht = null;
        if (!z.los) return;
        if (!ruhig() && z.t.animate) z.t.animate([{ transform: von }, { transform: 'none' }], { duration: 260, easing: KURVE });
        const l = G.wert('bloecke');
        const neu = [...plan.children].map(t => l.find(b => b.id === t.dataset.id));
        if (neu.some((b, i) => b !== l[i])) bloeckeSetzen(mitPaaren(neu, paarListe(l)), z.t.dataset.id);
    }
    function rutschen(tun, ohne) {
        const alle = [...plan.children].filter(t => t !== ohne), vor = alle.map(t => [t.offsetLeft, t.offsetTop]);
        tun();
        if (ruhig()) return;
        alle.forEach((t, i) => {
            const dx = vor[i][0] - t.offsetLeft, dy = vor[i][1] - t.offsetTop;
            if ((dx || dy) && t.animate) t.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 200, easing: KURVE });
        });
    }

    // ── Die echte Seite ──────────────────────────────────────────────
    // Bloecke gleiten an ihren neuen Platz, statt zu springen: so sieht man, WAS sich bewegt hat.
    // `danach` misst die Seite: das muss VOR den Bewegungen laufen, waehrenddessen liefert
    // getBoundingClientRect() noch den alten Platz und die Seite rollte genau dorthin.
    function mitGleiten(tun, danach) {
        const teile = G.BLOECKE.map(b => document.querySelector('.container ' + b.wo)).filter(Boolean);
        const vor = teile.map(t => t.getBoundingClientRect());
        // Beim Umsortieren haelt sich Chrome sonst an einem wandernden Block fest und verstellt die Seite.
        const h = document.documentElement;
        h.style.overflowAnchor = 'none';
        requestAnimationFrame(() => requestAnimationFrame(() => { h.style.overflowAnchor = ''; }));
        tun();
        const jetztLage = teile.map(t => t.getBoundingClientRect());
        if (danach) danach();
        if (ruhig() || chatOffen()) return;
        teile.forEach((t, i) => {
            const n = jetztLage[i], v = vor[i];
            if (!v.height || !n.height || !t.animate) return;
            const z = t.currentCSSZoom || 1, dx = (v.left - n.left) / z, dy = (v.top - n.top) / z;
            if (Math.abs(dx) > 1 || Math.abs(dy) > 1) t.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 420, easing: KURVE });
        });
    }
    const chatOffen = () => { const v = document.getElementById('aicView'); return !!v && !v.hidden; };
    function zeigeBlock(id) {
        const b = G.BLOECKE.find(x => x.id === id);
        if (b && G.wert('bloecke').find(x => x.id === id).an) zeigeOrt([b.wo]);
    }
    // Der Block, der zwischen zwei Aufbauten am weitesten gewandert ist (oder ein- und ausgeblendet wurde).
    function bewegt(vor, nach) {
        let id = null, weit = 0;
        nach.forEach((b, i) => {
            const j = vor.findIndex(x => x.id === b.id), w = Math.abs(i - j) || (vor[j].an !== b.an ? 1 : 0);
            if (w > weit) { weit = w; id = b.id; }
        });
        return id;
    }
    function zeigeOrt(orte) {
        if (!orte || chatOffen()) return;
        const ziel = orte.map(s => document.querySelector(s)).find(t => t && t.getClientRects().length);
        if (!ziel) return;
        const oben = window.mwlOrdner ? mwlOrdner.rand().oben : 0;
        const r = ziel.getBoundingClientRect(), hoehe = breit() ? window.innerHeight : window.innerHeight - blatt.offsetHeight;
        if (r.top >= oben && (r.bottom <= hoehe || r.top < hoehe * 0.35)) return;
        window.scrollTo({ top: Math.max(0, window.scrollY + r.top - 20 - oben), behavior: ruhig() ? 'auto' : 'smooth' });
    }

    function platz(an) {
        const h = document.documentElement, wrap = document.querySelector('.page-wrap');
        const vor = wrap.getBoundingClientRect(), anteil = window.scrollY / Math.max(1, vor.height);
        const breite = h.clientWidth - (window.mwlOrdner ? mwlOrdner.rand().links : 0);
        h.style.setProperty('--g-zoom', ((breite - BLATT_BREITE) / breite).toFixed(4));
        h.classList.toggle('g-offen', an);
        if (!an) h.style.removeProperty('--g-zoom');
        if (!breit()) return;
        window.scrollTo({ top: anteil * wrap.getBoundingClientRect().height, behavior: 'instant' });
        const nach = wrap.getBoundingClientRect(), s = vor.width / nach.width;
        if (ruhig() || chatOffen() || !wrap.animate || !(s > 0)) return;
        const z = wrap.currentCSSZoom || 1;
        wrap.animate([{ transformOrigin: '0 0', transform: 'translate(' + (vor.left - nach.left) / z + 'px,' + (vor.top - nach.top) / z + 'px) scale(' + s + ')' },
            { transformOrigin: '0 0', transform: 'none' }], { duration: 380, easing: KURVE });
    }

    // ── Blatt ────────────────────────────────────────────────────────
    function bauen() {
        blatt = el('<aside class="gb" role="dialog" aria-labelledby="gbTitel" tabindex="-1" hidden>' +
            '<header class="gb-kopf"><h2 class="gb-titel" id="gbTitel"></h2>' +
            '<button type="button" class="gb-k" id="gbUndo">' + icon('undo') + '</button>' +
            '<button type="button" class="gb-k" id="gbZu">' + icon('x') + '</button></header>' +
            '<div class="gb-mitte"><div class="gb-looks" role="group"></div>' +
            '<div class="gb-reiter" role="tablist"></div>' +
            '<div class="gb-rumpf" role="tabpanel" id="gbRumpf" tabindex="-1"></div>' +
            '<footer class="gb-fuss"><span></span><button type="button" id="gbAlles"></button></footer></div></aside>');
        const $ = (s) => blatt.querySelector(s);
        rumpf = $('.gb-rumpf');
        mitte = $('.gb-mitte');
        $('#gbTitel').textContent = T('Gestalten', 'Customize');
        const beschriften = (s, t) => { $(s).title = t; $(s).setAttribute('aria-label', t); };
        beschriften('#gbUndo', T('Rückgängig', 'Undo'));
        beschriften('#gbZu', T('Schließen', 'Close'));
        $('.gb-fuss > span').textContent = T('Dein PDF bleibt, wie es ist.', 'Your PDF stays as it is.');
        $('#gbAlles').textContent = T('Zurücksetzen', 'Reset');
        $('#gbZu').onclick = zu;
        $('#gbUndo').onclick = () => { const v = stapel.pop(); zug = ''; if (v) { const war = G.wert('bloecke'); mitGleiten(() => { G.setzenAlle(v.vor); hellSetzen(v.hell); }, () => zeigeBlock(bewegt(war, G.wert('bloecke')))); } nachziehen(); };
        $('#gbAlles').onclick = () => mitGleiten(() => aendern(Object.fromEntries(Object.keys(G.stand()).map(k => [k, G.standard(k)]))));

        const looks = $('.gb-looks');
        looks.setAttribute('aria-label', T('Fertige Looks', 'Ready-made looks'));
        G.LOOKS.forEach(id => {
            const b = el('<button type="button" class="gb-look"><span class="gb-look-b gb-look--' + id + '" aria-hidden="true"><b>51</b><i></i></span><span class="gb-look-n"></span></button>');
            b.dataset.look = id;
            b.lastElementChild.textContent = T(LOOK_NAMEN[id][0], LOOK_NAMEN[id][1]);
            b.onclick = () => { messen('look_' + id); mitGleiten(() => aendern(G.lookWerte(id), '', id === 'nacht' ? false : undefined)); };
            looks.append(b);
        });
        const leiste = $('.gb-reiter');
        [['seite', T('Seite', 'Page')], ['stil', T('Stil', 'Style')], ['assistent', T('Assistent', 'Assistant')]].forEach(([id, name]) => {
            const b = el('<button type="button" role="tab" aria-controls="gbRumpf" id="gbR-' + id + '"></button>');
            b.textContent = name;
            b.dataset.r = id;
            b.onclick = () => wechseln(id);
            leiste.append(b);
        });
        leiste.addEventListener('keydown', (e) => {
            const weg = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
            if (!weg) return;
            const alle = [...leiste.children], b = alle[(alle.indexOf(document.activeElement) + weg + alle.length) % alle.length];
            wechseln(b.dataset.r);
            b.focus();
        });
        // Die Seite hat Kuerzel auf einzelnen Buchstaben (n, e, f): im Blatt getippt gelten sie nicht.
        blatt.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
        wischen($('.gb-kopf'));
        document.body.append(blatt);
    }
    function nachziehen() {
        if (!blatt) return;
        const l = G.lookJetzt();
        blatt.querySelectorAll('.gb-look').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.look === l)));
        blatt.querySelector('#gbUndo').disabled = !stapel.length;
        blatt.querySelector('#gbAlles').disabled = G.istStandard();
        rumpf.querySelectorAll('*').forEach(x => { if (x.nachziehen) x.nachziehen(); });
    }
    function wechseln(id) {
        jetzt = id;
        // Der Assistent liegt als Vorschau dahinter. "leise": zaehlt nicht als geoeffnet und nimmt keinen Fokus.
        if (id === 'assistent' && !chatOffen() && window.AISChat) AISChat.oeffnen(undefined, true);
        if (id === 'seite' && chatOffen()) AISChat.schliessen(true);
        const v = document.getElementById('aicView');
        if (v) v.setAttribute('aria-modal', 'false');
        blatt.querySelectorAll('.gb-reiter > button').forEach(b => {
            const an = b.dataset.r === id;
            b.setAttribute('aria-selected', String(an));
            b.tabIndex = an ? 0 : -1;
        });
        rumpf.setAttribute('aria-labelledby', 'gbR-' + id);
        rumpf.replaceChildren(...reiter[id]().filter(g => !g.nurBreit || breit()).map(gruppe));
        rumpf.scrollTop = 0;
        // Schmal kleben die Reiter oben: beim Wechsel an den Anfang des Reiters, nicht zurueck zu den Looks.
        mitte.scrollTop = Math.min(mitte.scrollTop, blatt.querySelector('.gb-looks').offsetHeight);
        nachziehen();
    }

    function auf(ort) {
        if (!blatt) bauen();
        if (offen) { wechseln(ort || jetzt); return; }
        offen = true;
        messen('offen');
        // Zurueck-Taste und -Geste auf Android schliessen das Blatt, statt die Seite zu verlassen.
        if (!breit() && window.CloseWatcher) { wache = new CloseWatcher(); wache.onclose = () => { wache = null; zu(); }; }
        G.schriftHolen();
        zurueckZu = document.activeElement;
        chatWarOffen = chatOffen();
        blatt.hidden = false;
        platz(true);
        wechseln(ort || (chatWarOffen ? 'assistent' : 'seite'));
        if (!ruhig() && blatt.animate) blatt.animate([{ transform: breit() ? 'translateX(100%)' : 'translateY(100%)' }, { transform: 'none' }], { duration: 380, easing: KURVE });
        blatt.focus({ preventScroll: true });
        // Schmal bleibt nur die obere Haelfte frei, und die zeigt am Seitenanfang Kopf und Hinweise.
        if (!breit()) zeigeOrt(['.hf-buehne']);
    }
    function zu() {
        if (!offen) return;
        offen = false;
        if (wache) { wache.destroy(); wache = null; }
        const v = document.getElementById('aicView');
        if (v) v.setAttribute('aria-modal', 'true');
        // Dahin zurueck, wo der Nutzer war: der Reiter "Assistent" hat den Chat nur zum Ansehen aufgemacht.
        if (window.AISChat && chatOffen() !== chatWarOffen) { if (chatWarOffen) { AISChat.oeffnen(undefined, true); AISChat.zurueckTaste(); } else AISChat.schliessen(true); }
        platz(false);
        const fertig = () => { if (!offen) blatt.hidden = true; blatt.style.transform = ''; };
        if (ruhig() || !blatt.animate) fertig();
        else {
            const a = blatt.animate([{ transform: blatt.style.transform || 'none' }, { transform: breit() ? 'translateX(100%)' : 'translateY(100%)' }], { duration: 240, easing: KURVE });
            a.onfinish = fertig;
            a.oncancel = fertig;
        }
        const ziel = zurueckZu && zurueckZu.isConnected && zurueckZu.getClientRects().length ? zurueckZu : document.getElementById('gestaltenKnopf');
        if (ziel) ziel.focus({ preventScroll: true });
    }
    // Schmal liegt das Blatt unten: am Kopf nach unten wischen schliesst es.
    function wischen(kopf) {
        let s = null;
        kopf.addEventListener('pointerdown', (e) => {
            if (breit() || e.target.closest('button')) return;
            s = { y: e.clientY, t: e.timeStamp, d: 0 };
            kopf.setPointerCapture(e.pointerId);
        });
        kopf.addEventListener('pointermove', (e) => {
            if (!s) return;
            s.d = Math.max(0, e.clientY - s.y);
            s.v = s.d / Math.max(1, e.timeStamp - s.t);
            blatt.style.transform = 'translateY(' + s.d + 'px)';
        });
        const ende = () => {
            if (!s) return;
            const { d, v } = s;
            s = null;
            if (d > 110 || (d > 24 && v > 0.5)) { zu(); return; }
            blatt.style.transform = '';
            if (d && !ruhig() && blatt.animate) blatt.animate([{ transform: 'translateY(' + d + 'px)' }, { transform: 'none' }], { duration: 260, easing: KURVE });
        };
        kopf.addEventListener('pointerup', ende);
        kopf.addEventListener('pointercancel', ende);
    }

    // Capture an window: Escape schliesst zuerst dieses Blatt, erst beim naechsten Mal den Chat darunter
    // (dessen Listener haengt am document).
    window.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !offen || document.querySelector('.modal.active')) return;
        e.stopImmediatePropagation();
        e.preventDefault();   // sonst schliesst der CloseWatcher des Chats gleich mit
        zu();
    }, true);
    window.addEventListener('resize', () => {
        if (offen) document.documentElement.style.setProperty('--g-zoom', ((document.documentElement.clientWidth - BLATT_BREITE) / document.documentElement.clientWidth).toFixed(4));
    });
    // Geaendert in einem anderen Tab
    document.addEventListener('bhgestaltung', () => { if (offen) nachziehen(); });

    window.BHGestalten = { auf, zu };
})();
