// ═══ BH GESTALTUNG MODULE ═══
// "Gestalten": was jeder an seiner Berichtsheft-Seite und am Assistenten umstellt — Aufbau, Papier,
// Schrift, Form, Licht. Diese Datei haelt den Stand und legt ihn an, das Blatt mit den Reglern ist
// bh-gestaltung-ui.js, die Wirkung steht in gestaltung.css.
//
// Warum eine eigene Stelle: die Farben unter Dashboard > Einstellungen erreichen die meisten
// Berichtsheft-Nutzer nie, sie kommen direkt hierher (Rueckmeldung des Nutzers, 22.12.2026).
//
// Laeuft als normales Skript im <head>, damit alles VOR dem ersten Bild gilt. Regeln:
// - Ohne Auswahl steht nichts am <html> und nichts im Speicher: die Seite ist dann exakt die alte.
//   Gespeichert werden nur Abweichungen, eine neue Vorgabe erreicht so auch alte Nutzer.
// - Alles laeuft durch pruefen(). Kaputte oder fremde Werte fallen weg, nie die Seite.
// - Die eigene Farbe steht NUR hier und nie in tg_pro_data: sie soll die App nicht mitfaerben.
// - Das PDF liest hiervon nichts. Der Nachweis sieht fuer die IHK immer gleich aus.
(function () {
    'use strict';

    const KEY = 'bh_gestaltung_v1';
    const root = document.documentElement;

    // Erster Wert = Vorgabe.
    const AUSWAHL = {
        tisch: ['standard', 'schlicht', 'farbig', 'matte'],
        schrift: ['heft', 'buch', 'maschine', 'hand', 'schlicht'],
        groesse: ['normal', 'klein', 'gross'],
        form: ['rund', 'weich', 'kantig'],
        breite: ['normal', 'schmal', 'breit'],
        buehne: ['rechts', 'links', 'mitte', 'ohne'],
        liste: ['streifen', 'karten', 'kompakt'],
        papier: ['weiss', 'grau', 'farbig', 'nacht'],
        lineatur: ['liniert', 'kariert', 'punkte', 'blanko'],
        papierschrift: ['getippt', 'hand', 'maschine'],
        feld: ['mitte', 'oben', 'unten'],
        chatbreite: ['normal', 'schmal', 'breit'],
        entwurf: ['karte', 'blatt']
    };
    const ZAHL = { lichtkraft: [0.4, 1.6, 1], tempo: [0, 3, 1] };
    const SCHALTER = ['licht', 'untertitel', 'beispiele', 'stil', 'vorwissen'];
    const GRUSS_MAX = 60;

    // fest = laesst sich verschieben, aber nicht ausblenden: ohne die Liste kaeme niemand mehr
    // an seine Berichte.
    const BLOECKE = [
        { id: 'buehne', wo: '.hf-buehne' },
        { id: 'zahlen', wo: '.hf-kaestchen' },
        { id: 'freunde', wo: '.hf-freunde' },
        { id: 'jahr', wo: '.hf-jahr' },
        { id: 'wochen', wo: '.hf-wochen', fest: true },
        { id: 'beispiele', wo: '.hf-bsp' },
        { id: 'schatten', wo: '.sb-entry' },
        { id: 'fakten', wo: '.hf-fakten' }
    ];

    const plan = (...teile) => teile.map(t => {
        const [id, art] = t.split(':');
        return { id, an: art !== 'aus', halb: art === 'halb' };
    });
    // Ein Look stellt die ganze Gestaltung, laesst aber Farbe, Schriftgroesse und Begruessung in Ruhe:
    // die sind persoenlich bzw. Lesbarkeit.
    const LOOKS = [
        { id: 'standard', werte: {} },
        { id: 'schulheft', werte: { schrift: 'hand', lineatur: 'kariert', papierschrift: 'hand', liste: 'karten', buehne: 'links', entwurf: 'blatt' } },
        { id: 'nacht', werte: { tisch: 'schlicht', papier: 'nacht', form: 'weich', lineatur: 'blanko', lichtkraft: 1.3, entwurf: 'blatt' } },
        { id: 'fokus', werte: { breite: 'schmal', buehne: 'ohne', liste: 'kompakt', feld: 'unten', licht: false, stil: false, vorwissen: false },
            bloecke: plan('buehne', 'zahlen:aus', 'freunde:aus', 'wochen', 'jahr:aus', 'beispiele:aus', 'schatten:aus', 'fakten:aus') },
        { id: 'akte', werte: { schrift: 'buch', form: 'kantig', papier: 'grau', papierschrift: 'maschine', entwurf: 'blatt', lichtkraft: 0.6 } },
        { id: 'werkstatt', werte: { tisch: 'matte', schrift: 'maschine', form: 'kantig', lineatur: 'punkte', breite: 'breit', buehne: 'ohne', liste: 'kompakt', tempo: 0.4 },
            bloecke: plan('zahlen', 'freunde', 'buehne:halb', 'jahr:halb', 'wochen', 'beispiele:halb', 'schatten:halb', 'fakten:aus') }
    ];
    const PERSOENLICH = ['farbe', 'groesse', 'gruss'];

    // Schriften, die die Seite nicht ohnehin laedt: erst holen, wenn sie gewaehlt sind.
    const SCHRIFT_CSS = { buch: '/Assets/fonts/bricolage-grotesque-dm-serif-display-c380c273.css?v=27a46ccaac' };

    const blockPlan = () => BLOECKE.map(b => ({ id: b.id, an: true, halb: false }));
    const STANDARD = { farbe: null, gruss: '', bloecke: blockPlan() };
    for (const k in AUSWAHL) STANDARD[k] = AUSWAHL[k][0];
    for (const k in ZAHL) STANDARD[k] = ZAHL[k][2];
    SCHALTER.forEach(k => { STANDARD[k] = true; });

    const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const kopie = (o) => JSON.parse(JSON.stringify(o));

    function bloeckePruefen(v) {
        if (!Array.isArray(v)) return undefined;
        const da = new Set(), aus = [];
        v.forEach(x => {
            const b = x && BLOECKE.find(y => y.id === x.id);
            if (!b || da.has(b.id)) return;
            da.add(b.id);
            aus.push({ id: b.id, an: b.fest ? true : x.an !== false, halb: x.halb === true });
        });
        // Ein spaeter dazugekommener Block steht hinter seinem Vorgaenger aus der Vorgabe und ist an oder aus
        // wie dieser: wer „Fokus“ gespeichert hat, soll nicht ploetzlich einen neuen Teil sehen.
        BLOECKE.forEach((b, i) => {
            if (da.has(b.id)) return;
            const vor = i ? aus.findIndex(x => x.id === BLOECKE[i - 1].id) : -1;
            aus.splice(vor + 1, 0, { id: b.id, an: b.fest || vor < 0 || aus[vor].an, halb: false });
        });
        return aus;
    }
    function pruefen(k, v) {
        if (AUSWAHL[k]) return AUSWAHL[k].includes(v) ? v : undefined;
        if (ZAHL[k]) {
            if (typeof v !== 'number' || !isFinite(v)) return undefined;
            return Math.round(Math.min(ZAHL[k][1], Math.max(ZAHL[k][0], v)) * 100) / 100;
        }
        if (SCHALTER.includes(k)) return typeof v === 'boolean' ? v : undefined;
        if (k === 'farbe') return v === null || /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
        if (k === 'gruss') return typeof v === 'string' ? v.replace(/\s+/g, ' ').trimStart().slice(0, GRUSS_MAX) : undefined;
        if (k === 'bloecke') return bloeckePruefen(v);
        return undefined;
    }
    function zusammen(roh) {
        const s = kopie(STANDARD);
        if (roh && typeof roh === 'object') for (const k in STANDARD) {
            const v = k in roh ? pruefen(k, roh[k]) : undefined;
            if (v !== undefined) s[k] = v;
        }
        return s;
    }

    let stand = zusammen(null);
    function lesen() {
        try { stand = zusammen(JSON.parse(localStorage.getItem(KEY) || 'null')); }
        catch (e) { stand = zusammen(null); }
    }
    function merken() {
        const ab = {};
        for (const k in STANDARD) if (!gleich(stand[k], STANDARD[k])) ab[k] = stand[k];
        try {
            if (Object.keys(ab).length) localStorage.setItem(KEY, JSON.stringify(ab));
            else localStorage.removeItem(KEY);
        } catch (e) { /* Privatmodus: gilt dann bis zum Neuladen */ }
    }

    // ── Anlegen ──────────────────────────────────────────────────────
    let farbeGesetzt = false;
    function farbeAnlegen() {
        const st = root.style, hex = stand.farbe;
        if (hex) {
            const n = parseInt(hex.slice(1), 16), rgb = [n >> 16, (n >> 8) & 255, n & 255].join(',');
            st.setProperty('--primary', hex);
            st.setProperty('--primary-rgb', rgb);
            st.setProperty('--primary-dim', 'rgba(' + rgb + ',0.15)');
            farbeGesetzt = true;
        } else if (farbeGesetzt) {
            // Zurueck auf die App-Farbe: die setzt syncTheme() am Seitenende (Ereignis bhgestaltung).
            ['--primary', '--primary-rgb', '--primary-dim'].forEach(p => st.removeProperty(p));
            farbeGesetzt = false;
        }
    }
    function schriftHolen(name) {
        const url = SCHRIFT_CSS[name];
        if (!url || document.querySelector('link[data-g-schrift="' + name + '"]')) return;
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = url;
        l.dataset.gSchrift = name;
        document.head.appendChild(l);
    }
    function anlegen() {
        for (const k in AUSWAHL) {
            const name = 'data-g-' + k;
            if (stand[k] === STANDARD[k]) root.removeAttribute(name);
            else root.setAttribute(name, stand[k]);
        }
        const ohne = SCHALTER.filter(k => !stand[k]);
        if (ohne.length) root.setAttribute('data-g-ohne', ohne.join(' '));
        else root.removeAttribute('data-g-ohne');
        schriftHolen(stand.schrift);
        farbeAnlegen();
    }

    // Halbe Bloecke stehen nur paarweise nebeneinander. Einer allein liesse rechts ein Loch,
    // er bekommt deshalb die ganze Breite, bis ein zweiter dazukommt.
    function halbePaare(liste) {
        const da = liste.filter(b => b.an), paare = new Set();
        for (let i = 0; i < da.length - 1; i++) {
            if (da[i].halb && da[i + 1].halb) { paare.add(da[i].id); paare.add(da[i + 1].id); i++; }
        }
        return paare;
    }
    // Kennzahlen gehoeren in die Buehne, solange sie direkt darauf folgen (so ist die Vorgabe).
    function zahlenInBuehne(liste) {
        const da = liste.filter(b => b.an), i = da.findIndex(b => b.id === 'buehne');
        return i >= 0 && !!da[i + 1] && da[i + 1].id === 'zahlen' && !da[i].halb && !da[i + 1].halb;
    }

    // Echter Umzug im DOM statt CSS order: Tab-Taste und Vorlesen folgen sonst der alten Reihenfolge.
    // Laeuft direkt hinter .container (Inline-Aufruf in der Seite), also vor dem ersten Bild.
    let umgezogen = false;
    function ordnen() {
        const c = document.querySelector('.container');
        if (!c) return;
        if (!umgezogen && gleich(stand.bloecke, STANDARD.bloecke)) return;
        const el = {};
        for (const b of BLOECKE) el[b.id] = document.querySelector('.container ' + b.wo);
        if (!umgezogen) {
            // Die zwei Karten zieht bh-b2b-ui.js in den Seitenkopf, bis dahin sind sie leer.
            // Zwischen den Bloecken stoerten sie den Vergleich unten.
            ['bhPushKarte', 'b2bCard'].forEach(id => { const e = document.getElementById(id); if (e && e.parentNode === c) c.insertBefore(e, el.buehne); });
        }
        umgezogen = true;
        const paare = halbePaare(stand.bloecke), drin = zahlenInBuehne(stand.bloecke);
        if (drin && el.zahlen && el.buehne) {
            const links = el.buehne.querySelector('.hf-links'), now = links && links.querySelector('.hf-now');
            if (links && el.zahlen.parentNode !== links) links.insertBefore(el.zahlen, now ? now.nextSibling : null);
        }
        let danach = null;
        for (let i = stand.bloecke.length - 1; i >= 0; i--) {
            const b = stand.bloecke[i], e = el[b.id];
            if (!e) continue;
            e.classList.toggle('g-weg', !b.an);
            e.classList.toggle('g-halb', paare.has(b.id));
            if (b.id === 'zahlen' && drin) continue;
            if (e.parentNode !== c || e.nextElementSibling !== danach) c.insertBefore(e, danach);
            danach = e;
        }
        c.classList.toggle('g-raster', paare.size > 0);
    }

    function melden(was) {
        anlegen();
        if (was.includes('bloecke')) ordnen();
        document.dispatchEvent(new CustomEvent('bhgestaltung', { detail: was }));
    }
    function setzenAlle(neu) {
        const vorher = stand;
        stand = zusammen(Object.assign({}, stand, neu));
        const was = Object.keys(STANDARD).filter(k => !gleich(vorher[k], stand[k]));
        if (!was.length) return;
        merken();
        melden(was);
    }

    function lookWerte(id) {
        const l = LOOKS.find(x => x.id === id);
        if (!l) return null;
        const w = kopie(STANDARD);
        PERSOENLICH.forEach(k => { delete w[k]; });
        Object.assign(w, l.werte);
        if (l.bloecke) w.bloecke = bloeckePruefen(l.bloecke);
        // Selbst gebauter Aufbau bleibt beim Look-Wechsel stehen. Stammt er aus einem anderen Look,
        // geht er mit ihm — sonst fehlten nach "Fokus" im naechsten Look fuenf Bloecke.
        else if (LOOKS.some(x => x.bloecke && gleich(bloeckePruefen(x.bloecke), stand.bloecke))) w.bloecke = blockPlan();
        else w.bloecke = kopie(stand.bloecke);
        return w;
    }
    function lookJetzt() {
        const l = LOOKS.find(x => {
            const w = lookWerte(x.id);
            return Object.keys(w).every(k => gleich(w[k], stand[k]));
        });
        return l ? l.id : null;
    }

    lesen();
    // Hell/Dunkel merkt sich bh-ui-helfer.js (restoreTheme) und setzt es erst nach dem Laden:
    // wer hell eingestellt hat, sah bei jedem Aufruf kurz die dunkle Seite.
    // Wer hier nie selbst umgeschaltet hat, bekommt den Modus der App: beide teilen sich seit v10.5 die Navigation.
    try {
        const app = () => ((JSON.parse(localStorage.getItem('tg_pro_data') || '{}') || {}).settings || {}).themeMode;
        const wahl = localStorage.getItem('berichtsheft_theme') || app();
        if (wahl === 'light' || (wahl === 'system' && matchMedia('(prefers-color-scheme: light)').matches)) root.setAttribute('data-theme', 'light');
    } catch (e) { /* Privatmodus */ }
    anlegen();
    window.addEventListener('storage', (e) => {
        if (e.key !== KEY) return;
        const vorher = stand;
        lesen();
        melden(Object.keys(STANDARD).filter(k => !gleich(vorher[k], stand[k])));
    });

    window.BHGestaltung = {
        AUSWAHL, ZAHL, BLOECKE, GRUSS_MAX, KEY,
        LOOKS: LOOKS.map(l => l.id),
        wert: (k) => stand[k],
        stand: () => kopie(stand),
        standard: (k) => kopie(STANDARD[k]),
        istStandard: () => gleich(stand, STANDARD),
        setzen: (k, v) => setzenAlle({ [k]: v }),
        setzenAlle,
        zuruecksetzen: () => setzenAlle(kopie(STANDARD)),
        look: (id) => { const w = lookWerte(id); if (w) setzenAlle(w); },
        lookJetzt, lookWerte, schriftHolen: () => Object.keys(SCHRIFT_CSS).forEach(schriftHolen), halbePaare, zahlenInBuehne, ordnen
    };
})();
