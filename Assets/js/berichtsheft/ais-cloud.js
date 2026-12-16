// ═══ AIS-CLOUD ═══
// Der Cloud-Zweig des Generators: Rate-Limit, Prompt-Bau je Schreibform, die
// Reparatur der Modell-Antwort und der Aufruf beim Proxy.
//
// Die lokale Engine steht bewusst woanders (ais-studio.js). Beide bauen dieselbe
// Wochenstruktur, koennen aber Grundverschiedenes: das Sprachmodell formuliert
// frei, der Generator kombiniert nur. Was hier fehlt, fehlt im PROMPT — nicht im
// Code. Siehe .claude/notes/berichtsheft.md.
// Herausgeloest aus pages/berichtsheft/index.html.

window.AIS_CLOUD = (function () {
'use strict';

// Aus den Nachbarmodulen; beide stehen im HTML VOR dieser Datei.
const { PROFESSIONS, getCurrentSeason, UNIVERSAL_SCHULFAECHER } = window.AIS_BERUFE;
const { pickRandom, alsFliesstext, PLAN_TAG_INDEX } = window.AIS_SPRACHE;

// Aus dem Kern (ais-studio.js). Der reicht sie EINMAL herein, statt dass diese
// Datei sie holt: der Kern braucht seinerseits generateWithCloud, und zwei
// Dateien, die einander importieren, haben keine aufloesbare Ladereihenfolge.
//
// Bewusst `let` mit den GLEICHEN Namen wie im Kern. Dadurch steht jede Zeile
// darunter unveraendert so da wie vorher — `state.form`, `generateDayEntries(…)`.
// Ein Praefix (K.state) haette rund dreissig Stellen angefasst, von denen jede
// einzelne stumm haette danebengehen koennen.
let state, DAY_STATUS_LABELS, generateSchoolEntry, generateDayEntries,
    getCalendarWeek, _loadAufgabenForWeek, _buildTrackingPayload, _trackingHoursForDay;

const GEBRAUCHT = ['state', 'DAY_STATUS_LABELS', 'generateSchoolEntry', 'generateDayEntries',
    'getCalendarWeek', '_loadAufgabenForWeek', '_buildTrackingPayload', '_trackingHoursForDay'];

// Wirft statt still `undefined` zu behalten: ein fehlendes Stueck faellt sonst
// erst mitten in einer Generierung auf, und dann sieht es nach einem Fehler des
// Modells aus. tools/berichtsheft-module.test.mjs haelt die Liste gegen den Kern.
function verbinde(kern) {
    const fehlt = GEBRAUCHT.filter((n) => kern[n] === undefined);
    if (fehlt.length) throw new Error('[AIS_CLOUD] Kern unvollstaendig: ' + fehlt.join(', '));
    ({ state, DAY_STATUS_LABELS, generateSchoolEntry, generateDayEntries,
        getCalendarWeek, _loadAufgabenForWeek, _buildTrackingPayload, _trackingHoursForDay } = kern);
}

// ═══════════════════════════════════════
// CLOUD KI API INTEGRATION
// ═══════════════════════════════════════

// Worker-URL direkt (kein /api/* — Cloudflare Pages/Workers Routing-Konflikt).
// Localhost + Production gehen beide hier durch.
const CLOUD_PROXY = 'https://ai-proxy.myworklog.de';

// ═══════════════════════════════════════
// TAGESKONTINGENT — zaehlt der SERVER (seit v8.1.16)
// ═══════════════════════════════════════
// Der Proxy fuehrt je Geraet ein Tagesbudget in Tokens (workers/ai-proxy,
// Block KONTINGENT). Der Browser zaehlt nichts mehr selbst; er merkt sich nur
// den letzten Stand, den der Server gemeldet hat (Kopf X-MWL-Kontingent bzw.
// GET /kontingent), um ihn anzuzeigen. Bis v8.1.15 stand hier ein Zaehler
// "20 am Tag" im localStorage — einmal loeschen, und ein Geraet konnte den
// gemeinsamen OpenRouter-Topf fuer alle leeren.
// Generator UND Chat ziehen aus demselben Kontingent.
const RATE_LIMIT_COOLDOWN_MS = 10000;  // Doppelklick-Schutz, kein Kontingent
const KONTINGENT_SPEICHER = 'mwl_ki_kontingent';
const SCHNELL_SPEICHER = 'mwl_ki_schnell';
const DENKEN_SPEICHER = 'mwl_ki_denken';   // Thinking ohne Pass: verbraucht/frei im Zeitraum, den der Worker meldet (seit 19.11.2026 Kalendermonat)
const GERAET_SPEICHER = 'mwl_ki_geraet';

// Altbestand der browserseitigen Zaehler — wird nirgends mehr gelesen.
try { localStorage.removeItem('tg_ai_rl'); localStorage.removeItem('bh_chat_rl'); } catch (e) { }

// Zufalls-ID dieses Geraets. Der Server sieht sie nur gehasht mit einem
// Tagessalz; sie ist kein Konto und verbindet keine Tage miteinander.
function geraetId() {
    try {
        let id = localStorage.getItem(GERAET_SPEICHER);
        if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
            if (crypto.randomUUID) id = crypto.randomUUID();
            else {
                const b = crypto.getRandomValues(new Uint8Array(16));
                b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
                const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
                id = h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
            }
            localStorage.setItem(GERAET_SPEICHER, id);
        }
        return id;
    } catch (e) { return ''; }
}

// Kopfzeilen fuer JEDEN KI-Aufruf: Geraete-ID, und mit Ausbildungs-Pass dessen Token
// (mwl-pass.js legt es in mwl_pass ab). Der ai-proxy prueft die Signatur selbst und gibt
// dann das doppelte Kontingent (Worker v5.5, seit 01.11.2026 2x statt 5x) — ein gefaelschtes Token bringt nichts.
// Ein Aufruf ohne diesen Helfer bekommt still nur das normale Kontingent; deshalb nehmen
// ihn alle Stellen (ais-chat, Pass-Paket), nicht nur dieser Datei.
function kiKopf() {
    const k = { 'X-MWL-Geraet': geraetId() };
    try {
        const p = JSON.parse(localStorage.getItem('mwl_pass') || 'null');
        if (p && p.token && p.bis > Date.now()) k.Authorization = 'Bearer ' + p.token;
    } catch (e) { }
    return k;
}

const Kontingent = {
    // Der Server rechnet den Tag in Berliner Zeit — hier genauso, sonst gaelte
    // ein gemerkter Stand zwischen 0 und 2 Uhr noch als "heute".
    _tag() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' }); },
    _monat() { return this._tag().slice(0, 7); },
    // ISO-Kalenderwoche wie im Worker (wocheBerlin), z. B. '2026-W46'
    _woche() {
        const [j, m, t] = this._tag().split('-').map(Number);
        const d = new Date(Date.UTC(j, m - 1, t));
        d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
        const jahr = d.getUTCFullYear();
        return jahr + '-W' + String(Math.ceil(((d - Date.UTC(jahr, 0, 1)) / 864e5 + 1) / 7)).padStart(2, '0');
    },
    stand() {
        try {
            const d = JSON.parse(localStorage.getItem(KONTINGENT_SPEICHER) || 'null');
            return d && d.tag === this._tag() && d.limit > 0 ? d : null;
        } catch (e) { return null; }
    },
    _schreib(verbraucht, limit, erschoepft) {
        const d = { tag: this._tag(), verbraucht, limit, erschoepft: !!erschoepft || verbraucht >= limit };
        try { localStorage.setItem(KONTINGENT_SPEICHER, JSON.stringify(d)); } catch (e) { }
        try { window.dispatchEvent(new CustomEvent('mwl-kontingent', { detail: d })); } catch (e) { }
    },
    // Stand des Turbo-Kontingents (Worker v4.7, Kopf X-MWL-Schnell) — eigener Speicher,
    // weil eine schnelle Antwort BEIDE Zaehler belastet.
    schnell() {
        try {
            const d = JSON.parse(localStorage.getItem(SCHNELL_SPEICHER) || 'null');
            return d && d.tag === this._tag() && d.limit > 0 ? d : null;
        } catch (e) { return null; }
    },
    _schnellSchreib(verbraucht, limit, erschoepft) {
        const d = { tag: this._tag(), verbraucht, limit, erschoepft: !!erschoepft || verbraucht >= limit };
        try { localStorage.setItem(SCHNELL_SPEICHER, JSON.stringify(d)); } catch (e) { }
    },
    // Thinking ohne Pass (Kopf X-MWL-Denken-Frei "verbraucht/frei"). Seit 19.11.2026 je
    // Kalendermonat (X-MWL-Denken-Zeitraum: monat), 08.-19.11. je Woche; ohne Kopf je Tag.
    // null = kein Stand bekannt ODER Pass (dort gibt der Worker den Kopf nicht).
    denken() {
        try {
            const d = JSON.parse(localStorage.getItem(DENKEN_SPEICHER) || 'null');
            if (!d || !(d.frei > 0)) return null;
            const gilt = d.zeitraum === 'monat' ? d.monat === this._monat() : d.zeitraum === 'woche' ? d.woche === this._woche() : d.tag === this._tag();
            return gilt ? d : null;
        } catch (e) { return null; }
    },
    _denkenSchreib(verbraucht, frei, zeitraum) {
        const z = zeitraum === 'monat' || zeitraum === 'woche' ? zeitraum : 'tag';
        try { localStorage.setItem(DENKEN_SPEICHER, JSON.stringify({ tag: this._tag(), woche: this._woche(), monat: this._monat(), zeitraum: z, verbraucht, frei })); } catch (e) { }
    },
    ausKopf(response) {
        const h = response && response.headers;
        const s = h && h.get('X-MWL-Schnell'), sm = s && /^(\d+)\/(\d+)$/.exec(s);
        if (sm) this._schnellSchreib(+sm[1], +sm[2], false);
        const dk = h && h.get('X-MWL-Denken-Frei'), dm = dk && /^(\d+)\/(\d+)$/.exec(dk);
        if (dm) this._denkenSchreib(+dm[1], +dm[2], h.get('X-MWL-Denken-Zeitraum'));
        Stufe.ausKopf(response);
        // Zuletzt: _schreib loest 'mwl-kontingent' aus, dann stehen beide Staende schon.
        const v = h && h.get('X-MWL-Kontingent');
        const m = v && /^(\d+)\/(\d+)$/.exec(v);
        if (m) this._schreib(+m[1], +m[2], false);
    },
    erschoepft() {
        const d = this.stand();
        this._schreib(d ? d.limit : 1, d ? d.limit : 1, true);
    },
    async abrufen() {
        try {
            const r = await fetch(CLOUD_PROXY + '/kontingent', { headers: kiKopf(), cache: 'no-store' });
            if (!r.ok) return null;
            const j = await r.json();
            if (j && j.schnell && j.schnell.limit > 0) this._schnellSchreib(j.schnell.verbraucht | 0, j.schnell.limit, j.schnell.erschoepft);
            if (j && j.denken && j.denken.frei > 0) this._denkenSchreib(j.denken.verbraucht | 0, j.denken.frei, j.denken.zeitraum);
            else if (j && j.denken === null) { try { localStorage.removeItem(DENKEN_SPEICHER); } catch (e) { } }
            if (j && j.limit > 0) this._schreib(j.verbraucht | 0, j.limit, j.erschoepft);
            return this.stand();
        } catch (e) { return null; }
    },
};

// ═══════════════════════════════════════
// STUFEN — Modellwahl (seit v8.5.12, Worker v4.7)
// ═══════════════════════════════════════
// Wunsch des Nutzers (16.10.2026): wie bei einem Chatbot das Modell waehlen.
// "schnell" = zuerst ein BEZAHLTES Modell (Worker: MODELS_SCHNELL), kleineres
// Tageskontingent; "frei" = nur die Gratis-Kette, grosses Kontingent, Wartezeit.
// Die Namen sind eigene Produktnamen — bewusst KEINE echten Modellnamen: die
// Modelle dahinter wechseln alle paar Wochen (Gratis-Modelle verschwinden ohne
// Ankuendigung), der Name, den der Nutzer kennt, bleibt. Und ein fremder
// Markenname ("Gemini …") fuer ein anderes Modell waere eine Taeuschung.
const STUFE_SPEICHER = 'bh_ki_stufe';
// "denken" (v9.4.0, Worker v5.2) = Wunsch des Nutzers 26.10.2026: ein Schalter
// wie bei ChatGPT/Gemini, der nachdenken laesst und dafuer mehr Kontingent nimmt.
// Gleiches bezahltes Kontingent wie "schnell", der Worker bucht es doppelt.
const STUFEN = {
    schnell: { name: 'Kestrel 3.1 Turbo' },
    denken:  { name: 'Kestrel 3.1 Thinking' },
    frei:    { name: 'Albatros 2.5 Marathon' },
};
// Thinking gehoert seit 01.11.2026 zum Ausbildungs-Pass (die staerkeren Modelle kosten ein
// Vielfaches). Ohne Pass gibt es eine Antwort im Monat zum Ausprobieren — das ZAEHLT und
// ENTSCHEIDET der Worker (ai-proxy KONTINGENT.denkenFreiMonat); danach schreibt Turbo und der
// Kopf X-MWL-Denken: pass sagt warum. Hier deshalb keine Sperre, nur Anzeige (Kontingent.denken).
const Stufe = {
    get() {
        try { const v = localStorage.getItem(STUFE_SPEICHER); return v === 'frei' || v === 'denken' ? v : 'schnell'; }
        catch (e) { return 'schnell'; }
    },
    // Beide bezahlten Stufen teilen sich das Turbo-Kontingent.
    bezahlt() { return this.get() !== 'frei'; },
    set(s) {
        const neu = s === 'frei' || s === 'denken' ? s : 'schnell';
        try { localStorage.setItem(STUFE_SPEICHER, neu); } catch (e) { }
        try { window.dispatchEvent(new CustomEvent('mwl-stufe', { detail: { stufe: neu } })); } catch (e) { }
    },
    // Als Query-Parameter, nicht als Kopf: braucht keine CORS-Freigabe, und ein
    // Worker vor v4.7 ignoriert ihn einfach (= Gratis-Kette wie bisher).
    url(basis) {
        const b = String(basis || CLOUD_PROXY).replace(/\/$/, '') + '/';
        const s = this.get();
        return s === 'frei' ? b : b + '?stufe=' + s;
    },
    // Was WIRKLICH geantwortet hat (Kopf X-MWL-Stufe): "denken", "schnell", "frei" (z. B.
    // ohne Guthaben ausgewichen) oder "frei-kontingent" (Turbo fuer heute leer).
    zuletzt: null,
    ausKopf(response) {
        const v = response && response.headers && response.headers.get('X-MWL-Stufe');
        if (!v) return;
        this.zuletzt = v;
        // Warum nicht Turbo (Worker v4.9): '402', '429', 'zeit', 'form', 'langsamer' …
        this.grund = response.headers.get('X-MWL-Turbo-Grund') || '';
        // 'pass' = Thinking war gewuenscht, die 3 freien Antworten von heute sind verbraucht
        this.denkenGrund = response.headers.get('X-MWL-Denken') || '';
        try { window.dispatchEvent(new CustomEvent('mwl-stufe', { detail: { stufe: this.get(), geantwortet: v } })); } catch (e) { }
    },
};
const RateLimit = {
    _lastTs: 0,
    status() {
        const k = Kontingent.stand();
        return {
            cooldownMs: Math.max(0, (this._lastTs + RATE_LIMIT_COOLDOWN_MS) - Date.now()),
            bekannt: !!k,
            erschoepft: !!(k && k.erschoepft),
            rest: k ? Math.max(0, 1 - k.verbraucht / k.limit) : null,   // 0–1
        };
    },
    check() {
        const s = this.status();
        if (s.erschoepft) return {
            ok: false, reason: 'daily',
            message: L(
                'Dein KI-Kontingent für heute ist aufgebraucht. Morgen geht es weiter — bis dahin schreibt die lokale Engine.',
                'Your AI quota for today is used up. It resets tomorrow — the local engine writes until then.'),
        };
        if (s.cooldownMs > 0) return {
            ok: false, reason: 'cooldown',
            message: L(
                `Bitte noch ${Math.ceil(s.cooldownMs / 1000)}s warten, dann wieder generieren.`,
                `Please wait another ${Math.ceil(s.cooldownMs / 1000)}s, then generate again.`),
            cooldownMs: s.cooldownMs,
        };
        return { ok: true };
    },
    // Nur noch der Doppelklick-Schutz. Was verbraucht wurde, meldet der Server.
    increment() { this._lastTs = Date.now(); },
};

// Regelwerk je Schreibform fuer den Cloud-Prompt.
// stil      = die harten Formregeln (ersetzen den frueher fest verdrahteten
//             Block "max 10 Woerter / Partizip / keine Ich-Form")
// beispiel  = ein JSON-Beispiel IN DIESER FORM. Das Beispiel wiegt beim Modell
//             schwerer als jede Regel — stand dort ein Stichpunkt, kamen
//             Stichpunkte zurueck, egal was daneben steht.
// proTag    = wie viele entries-Elemente ein Tag hat
const CLOUD_FORM = {
    stichpunkte: {
        name: 'STICHPUNKTE (IHK-Standard)',
        stil: [
            'Jeder Eintrag startet DIREKT mit der Tätigkeit. Max 10 Wörter. EINE Tätigkeit, keine "und"-Verkettung.',
            'Form: "<Substantiv/Objekt> <Partizip>" — z.B. "<Komponente> konfiguriert", "<Dokument> erstellt".',
            'KEIN Satzzeichen am Ende. Keine Ich-Form. Keine Artikel am Satzanfang nötig.',
            '✗ Verboten: "Ich habe…", "Heute war ich…", ganze Sätze, Bewertungen ("viel gelernt").',
            // Wunsch des Nutzers (19.10.2026): gegliedert wie im IHK-Portal. Die
            // Unterpunkte bleiben eigene Array-Elemente mit "- " davor (bhGliederung
            // in bh-basis.js) — ein verschachteltes Array wuerde der Worker verwerfen.
            'GLIEDERUNG: Gehören mindestens ZWEI Tätigkeiten zu EINEM Oberthema (System, Projekt, Vorgang), steht zuerst der Oberpunkt als eigener Eintrag, danach jede Teilaufgabe als eigener Eintrag mit "- " davor. Beispiel: "Dokumentenmanagement in ELO betreut", "- Eingangsrechnungen erfasst und verschlagwortet", "- Lieferscheine den Bestellungen zugeordnet".',
            'Ein Unterpunkt gehört immer zum Oberpunkt direkt darüber. Höchstens eine Ebene. Einzelne Tätigkeiten ohne gemeinsames Thema bleiben normale Einträge OHNE "- ". Kein Oberpunkt mit nur einem Unterpunkt.',
        ],
        beispiel: '["Wartung der **Prüfstände** durchgeführt","- Wartungsprotokolle der Vorwoche gesichtet","- Defekte Baugruppe ausgetauscht","Ergebnisse im Prüfbericht dokumentiert"]',
        schulBeispiel: '["Rechtsformen von Unternehmen im Unterricht behandelt","Übungsaufgaben zur Kaufvertragsstörung bearbeitet","Fachbegriffe zum Thema wiederholt"]',
        proTag: '3-5 Stichpunkte',
    },
    saetze: {
        name: 'GANZE SÄTZE (3. Person, Passiv)',
        stil: [
            'Jeder Eintrag ist EIN vollständiger Satz mit Punkt am Ende (Sprache siehe [SPRACHE]).',
            'Passiv oder unpersönlich, 3. Person: "Die Baugruppe wurde ausgetauscht." — Artikel gehören dazu.',
            'Max 20 Wörter pro Satz. Eine Tätigkeit pro Satz.',
            '✗ Verboten: Ich-Form ("Ich habe…"), Stichpunkte ohne Verb, Bewertungen.',
            // Gemeldet 05.11.2026: in ganzen Sätzen kam nie eine Gliederung, die Regel stand nur bei den
            // Stichpunkten, und das Beispiel wiegt schwerer als jede Regel.
            'GLIEDERUNG: Gehören mindestens ZWEI Tätigkeiten zu EINEM Oberthema (System, Projekt, Vorgang), steht zuerst der Oberpunkt als eigener Satz, danach jede Teilaufgabe als eigener Satz mit "- " davor. Nutze das an jedem Tag, an dem zwei Tätigkeiten zusammengehören. Höchstens eine Ebene, kein Oberpunkt mit nur einem Unterpunkt. Einzelne Tätigkeiten ohne gemeinsames Thema bleiben normale Einträge.',
        ],
        beispiel: '["Die **Prüfstände** wurden gewartet.","- Die Wartungsprotokolle der Vorwoche wurden gesichtet.","- Die defekte Baugruppe wurde ausgetauscht.","Die Ergebnisse wurden im Prüfbericht dokumentiert."]',
        schulBeispiel: '["Im Unterricht wurden die Rechtsformen von Unternehmen behandelt.","Übungsaufgaben zur Kaufvertragsstörung wurden bearbeitet.","Die Fachbegriffe zum Thema wurden wiederholt."]',
        proTag: '3-5 Sätze',
    },
    ichform: {
        name: 'ICH-FORM',
        stil: [
            'Jeder Eintrag ist EIN vollständiger Satz in der Ich-Form mit Punkt am Ende.',
            'Perfekt: "Ich habe … <Partizip>." Artikel gehören dazu ("die Baugruppe", nicht "Baugruppe").',
            'Max 20 Wörter pro Satz. Eine Tätigkeit pro Satz.',
            '✗ Verboten: Passiv, Stichpunkte ohne Verb, Bewertungen ("hat Spaß gemacht"), "Wir haben…".',
            // Gemeldet 05.11.2026: in ganzen Sätzen kam nie eine Gliederung, die Regel stand nur bei den
            // Stichpunkten, und das Beispiel wiegt schwerer als jede Regel.
            'GLIEDERUNG: Gehören mindestens ZWEI Tätigkeiten zu EINEM Oberthema (System, Projekt, Vorgang), steht zuerst der Oberpunkt als eigener Satz, danach jede Teilaufgabe als eigener Satz mit "- " davor. Nutze das an jedem Tag, an dem zwei Tätigkeiten zusammengehören. Höchstens eine Ebene, kein Oberpunkt mit nur einem Unterpunkt. Einzelne Tätigkeiten ohne gemeinsames Thema bleiben normale Einträge.',
        ],
        beispiel: '["Ich habe die **Prüfstände** gewartet.","- Ich habe die Wartungsprotokolle der Vorwoche gesichtet.","- Ich habe die defekte Baugruppe ausgetauscht.","Ich habe die Ergebnisse im Prüfbericht dokumentiert."]',
        schulBeispiel: '["Ich habe im Unterricht die Rechtsformen von Unternehmen behandelt.","Ich habe Übungsaufgaben zur Kaufvertragsstörung bearbeitet.","Ich habe die Fachbegriffe zum Thema wiederholt."]',
        proTag: '3-5 Sätze',
    },
    fliesstext: {
        name: 'FLIESSTEXT',
        stil: [
            'entries enthält GENAU EIN Element: einen zusammenhängenden Absatz für den ganzen Tag.',
            'Ich-Form, Perfekt, 3-5 Sätze, durch Bindewörter verbunden ("zunächst", "anschließend", "zum Abschluss").',
            'Der Absatz nennt den Wochentag am Anfang. Artikel gehören dazu.',
            '✗ Verboten: Aufzählungen, Zeilenumbrüche, Spiegelstriche, mehr als ein Array-Element.',
        ],
        beispiel: '["Am Montag habe ich zunächst die Wartungsprotokolle der Vorwoche gesichtet und ausgewertet. Anschließend habe ich die defekte Baugruppe ausgetauscht und einen Funktionstest durchgeführt. Zum Abschluss habe ich die Ergebnisse im Prüfbericht dokumentiert."]',
        schulBeispiel: '["Am Donnerstag habe ich in der Berufsschule zunächst die Rechtsformen von Unternehmen behandelt. Anschließend habe ich Übungsaufgaben zur Kaufvertragsstörung bearbeitet. Zum Abschluss habe ich die Fachbegriffe zum Thema wiederholt."]',
        proTag: 'GENAU 1 Absatz (ein Array-Element)',
    },
};
// Formatierung wie im IHK-Portal (seit 01.11.2026, bh-text.js liest sie in Editor, Ansicht
// und PDF). Gilt für JEDE Schreibform, deshalb hier angehängt statt viermal ausgeschrieben.
// Ein bis zwei Begriffe je Tag: mit „sparsam, nicht in jedem Eintrag" kam gar nichts mehr
// (gemeldet 05.11.2026), und ein Bericht voller Fettdruck liest sich wie Werbung.
const FORMAT_REGEL = 'FORMATIERUNG (wie im IHK-Portal): Hebe je Tag die ein bis zwei wichtigsten Fachbegriffe, Systeme oder Programme mit **fett** hervor, je Eintrag höchstens einen. Andere Formatierung nur, wenn der Nutzer sie verlangt: *kursiv*, __unterstrichen__, Nummerierung mit "1. " am Eintragsanfang. Keine Überschriften, keine Emojis, keine anderen Markdown-Zeichen.';
Object.values(CLOUD_FORM).forEach(f => f.stil.push(FORMAT_REGEL));

const CLOUD_UMFANG = {
    kurz: { stichpunkte: '3 Einträge pro Tag', fliesstext: '2-3 Sätze im Absatz' },
    mittel: { stichpunkte: '4-5 Einträge pro Tag', fliesstext: '3-4 Sätze im Absatz' },
    ausfuehrlich: { stichpunkte: '6-7 Einträge pro Tag', fliesstext: '5-6 Sätze im Absatz' },
};

// ═══ Stundenplan der Klasse (seit v8.5.7) ═══
// Kommt ueber /klasse/ in die App-Daten (tg_pro_data.settings.school.stundenplan,
// Schluessel = getDay 1..5). Wunsch des Nutzers: die KI soll ueber das Fach
// schreiben, das wirklich war ("Mittwoch 2. Stunde PuG"), statt eines zu raten
// und z. B. Englisch zu erfinden, obwohl keins war. dayIdx: 0 = Montag.
// Seit v8.5.9 kennt der Plan Woche B, Blockwochen, Sondertage und Uhrzeiten — welche
// Fassung gilt, haengt am DATUM. Das Studio kennt nur die KW (ohne Jahr): genommen wird
// die KW, die am naechsten an heute liegt. MWLKlasse kommt aus /Assets/js/klasse-profil.js
// (auf /berichtsheft/ geladen); fehlt es, bleibt es bei der normalen Woche wie bis v8.5.8.
function _kwDatum(kw, dayIdx) {
    const heute = new Date();
    const montagDer = (jahr) => { const j4 = new Date(jahr, 0, 4); const m = new Date(j4); m.setDate(j4.getDate() - ((j4.getDay() + 6) % 7) + (kw - 1) * 7 + dayIdx); return m; };
    const kand = [heute.getFullYear() - 1, heute.getFullYear(), heute.getFullYear() + 1].map(montagDer);
    const d = kand.sort((a, b) => Math.abs(a - heute) - Math.abs(b - heute))[0];
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function _kwHeute() {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
    const j4 = new Date(d.getFullYear(), 0, 4);
    return 1 + Math.round(((d - j4) / 864e5 - 3 + ((j4.getDay() + 6) % 7)) / 7);
}
function _klassenPlanFuer(dayIdx, kw) {
    try {
        const d = JSON.parse(localStorage.getItem('tg_pro_data') || 'null');
        const sp = d && d.settings && d.settings.school && d.settings.school.stundenplan;
        if (!kw) kw = _kwHeute();
        if (sp && kw >= 1 && kw <= 53 && typeof window !== 'undefined' && window.MWLKlasse && window.MWLKlasse.planFuerDatum) {
            const r = window.MWLKlasse.planFuerDatum(sp, _kwDatum(kw, dayIdx), (d.settings.schoolRules || {}).blocks || []);
            return r && r.liste.length ? r.liste : null;
        }
        const l = sp && sp[String(dayIdx + 1)];
        if (!Array.isArray(l)) return null;
        const e = l.map(x => ({ s: Number(x && x.s) | 0, b: Number(x && x.b) | 0, f: String((x && x.f) || '').trim().slice(0, 60) }))
            .filter(x => x.f && x.s >= 1 && x.b >= x.s);
        return e.length ? e : null;
    } catch (err) { return null; }
}
// Woerter, an denen man ein ANDERES Schulfach erkennt (klein, ganze Woerter).
// Steht eines davon im Text eines Schultags, der laut Plan dieses Fach nicht
// hatte, ist der Text erfunden.
const FREMDE_FAECHER = ['englisch', 'deutsch', 'mathe', 'mathematik', 'politik', 'sport', 'religion', 'ethik',
    'wiso', 'sozialkunde', 'geschichte', 'physik', 'chemie', 'biologie', 'pug', 'bwl', 'spanisch', 'französisch'];
function _planFaecher(plan) { const u = []; plan.forEach(e => { if (!u.includes(e.f)) u.push(e.f); }); return u; }
function _planZeile(plan) { return plan.map(e => (e.s === e.b ? e.s + '.' : e.s + '.–' + e.b + '.') + ' Std. ' + (e.von ? '(' + e.von + '–' + e.bis + ') ' : '') + e.f).join(', '); }

function _buildCloudPrompt(professionId, options) {
    const prof = PROFESSIONS[professionId];
    const DAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
    const daysList = options.selectedDays.map(d => DAY_NAMES[d]).join(', ');
    // 🔴 Der NAME kommt vom Nutzer, der Wortschatz aus der Liste. "Baecker/in"
    // wird per _detectProfession auf 'gastronomie' abgebildet (deren Objekte
    // passen: Brotteig, Gaerschrank …) — stand hier prof.name zuerst, bekam ein
    // Baecker seinen Bericht als "Koch/Koechin" (gemessen 26.09.2026 im Chat).
    const profName = state.customProfession || prof?.name || professionId;
    const formId = CLOUD_FORM[options.form] ? options.form : 'stichpunkte';
    const F = CLOUD_FORM[formId];
    const umfangId = CLOUD_UMFANG[options.umfang] ? options.umfang : 'mittel';
    const mengeText = formId === 'fliesstext'
        ? CLOUD_UMFANG[umfangId].fliesstext
        : CLOUD_UMFANG[umfangId].stichpunkte;

    const ljHint = options.yearNum === 1
        ? '· 1. LJ: Grundlagen, unter Anleitung, einfache Routine-Aufgaben'
        : options.yearNum === 2
            ? '· 2. LJ: eigenständige Routine-Aufgaben, beginnende Verantwortung'
            : '· 3. LJ: komplexe/eigenverantwortliche Aufgaben, Anleitung von Jüngeren';

    // Eigene Berufe haben keine Faecherliste — dann die universellen Faecher
    // nennen statt "Rahmenlehrplan", sonst erfindet das Modell sich eines.
    const schoolTopicsHint = ((prof?.schoolTopics?.length ? prof.schoolTopics : UNIVERSAL_SCHULFAECHER) || []).slice(0, 5).join(', ');


    // Eigene Vorgabe ("So will es mein Ausbilder"). Steht bewusst NACH den
    // Formregeln und darf sie ueberschreiben — der Nutzer kennt seine Kammer.
    const formHintBlock = (options.formHint || '').trim()
        ? `\n- ⚠️ VORRANG vor allen Formregeln oben — eigene Vorgabe des Nutzers: ${String(options.formHint).trim()}`
        : '';

    const retryPrefix = options._retryHint
        ? `[ACHTUNG — VORHERIGER VERSUCH FALSCH] ${options._retryHint}\n\n`
        : '';

    // ✦ Tracking-Pipe: was der User laut Zeiterfassung wirklich gemacht hat.
    //   Steht über der Aufgaben-Pipe: Aufgaben sind geplant, das hier ist passiert.
    let trackingBlock = '';
    if (options.trackingData && options.trackingData.total > 0) {
        const per = options.trackingData.perDay || {};
        const lines = [];
        options.selectedDays.forEach(d => {
            const facts = per[d] || [];
            if (facts.length === 0) return;
            const hrs = options.trackingData.hours && options.trackingData.hours[d];
            const hrsTxt = hrs > 0 ? ` [${hrs} h erfasst]` : '';
            lines.push(`  · ${DAY_NAMES[d]}${hrsTxt}: ${facts.join(' | ')}`);
        });
        if (lines.length > 0) {
            trackingBlock = `

[ECHTE ZEITERFASSUNG — HÖCHSTE PRIORITÄT, noch vor allen anderen Inhalts-Regeln]
Das hat der User laut seiner eigenen Zeiterfassung tatsächlich getan. Diese Angaben sind KEINE Erfindung und müssen im Bericht ankommen:
- Jede genannte Angabe des Tages MUSS in den entries dieses Tages auftauchen — umformuliert in IHK-Partizip-Form, aber inhaltlich unverändert.
- Projekt- und Kundennamen aus diesem Block wörtlich übernehmen. Sie sind echt und von der [ANTI-HALLUZINATION]-Regel ausgenommen.
- Danach mit passenden Tätigkeiten zum Beruf auffüllen, bis der Tag 3-5 Einträge hat.
- Nichts hinzuerfinden, was den echten Angaben widerspricht.

${lines.join('\n')}
`;
        }
    }

    // ✦ Aufgaben-Pipe: Real-Tasks aus /pages/aufgaben/ als Anchor in den Prompt einspeisen
    let aufgabenBlock = '';
    if (options.aufgabenData && options.aufgabenData.total > 0) {
        const per = options.aufgabenData.perDay || {};
        const lines = [];
        options.selectedDays.forEach(d => {
            const tasks = (per[d] || []).slice(0, 4); // max 4 pro Tag, sonst zu viel
            if (tasks.length === 0) return;
            lines.push(`  · ${DAY_NAMES[d]}: ${tasks.join(' | ')}`);
        });
        if (lines.length > 0) {
            aufgabenBlock = `

[ECHTE AUFGABEN aus Wochenplanung — HOHE PRIORITÄT]
Der User hat folgende konkrete Aufgaben pro Tag eingetragen. Baue mindestens 1-2 davon pro Tag in die entries ein, formuliere sie IHK-konform um (Partizip-Form). Erweitere mit passenden Tätigkeiten zum Beruf, damit jeder Tag 3-5 Einträge hat. NIEMALS Aufgaben erfinden die nichts mit den Vorgaben zu tun haben.

${lines.join('\n')}
`;
        }
    }

    // 🔴 Der Bericht ist in der Sprache der Seite. Ohne diese Angabe
    // entscheidet das Modell selbst — und ein freies Modell hat einen
    // deutschen Wochenplan wortweise ins Englische uebersetzt und einen
    // englischen Ausbildungsnachweis geliefert. Der Prompt war komplett auf
    // Deutsch; das allein reicht nachweislich nicht.
    const _zielSprache = (typeof document !== 'undefined' && document.documentElement.lang === 'en')
        ? 'ENGLISCH' : 'DEUTSCH';

    // 🔴 Ein Schultag-Beispiel im Formatblock wiegt schwerer als jede Regel
    // weiter unten (siehe .claude/notes/berichtsheft.md). Ohne es hat das Modell
    // die Schultage regelmaessig mit Betriebs-Taetigkeiten gefuellt: im Beispiel
    // stand nur ein Tag mit isSchoolDay:false, und danach richtet es sich.
    const _schulIdxs = (Array.isArray(options.schoolDayIndices) ? options.schoolDayIndices : [])
        .filter(i => options.selectedDays.includes(i));
    const _hatSchule = _schulIdxs.length > 0;
    const _schulTagName = _hatSchule ? DAY_NAMES[_schulIdxs[0]] : '';
    // Stundenplan je Schultag (null = kein Plan fuer diesen Tag → wie bisher raten lassen)
    const _plaene = _schulIdxs.map(i => [i, _klassenPlanFuer(i, options.calendarWeek)]).filter(x => x[1]);
    const _ohnePlan = _schulIdxs.filter(i => !_plaene.some(x => x[0] === i));
    // Das Beispiel-Fach steht im Formatblock und wiegt schwer: mit Plan das echte nehmen
    const _beispielFach = (_plaene.length && _plaene[0][0] === _schulIdxs[0]) ? _planFaecher(_plaene[0][1]).join(', ') : 'Wirtschafts- und Sozialkunde';
    const _schulBeispielZeile = _hatSchule
        ? `,
  {"day":"${_schulTagName}","entries":${F.schulBeispiel || F.beispiel},"hours":8,"isSchoolDay":true,"schoolTopic":"${_beispielFach}"}`
        : '';

    const systemPrompt = `${retryPrefix}Du bist Auszubildender zum ${profName} im ${options.yearNum}. Lehrjahr und schreibst deinen wöchentlichen IHK-Berichtsheft.

[KRITISCH — ANTWORT-FORMAT]
Antwort = JSON-ARRAY mit GENAU ${options.selectedDays.length} VOLLSTÄNDIGEN Tag-Objekten. Jedes Element MUSS alle 5 Felder enthalten: day, entries, hours, isSchoolDay, schoolTopic.

✓ RICHTIG — Schreibform ${F.name}. Nur die STRUKTUR UND DIE FORM nachbauen; der Inhalt ist ein Beispiel eines anderen Berufs und wird NIEMALS wörtlich übernommen:
[
  {"day":"Montag","entries":${F.beispiel},"hours":8,"isSchoolDay":false,"schoolTopic":null}${_schulBeispielZeile}
]
(Insgesamt ${options.selectedDays.length} Tage — jeder Tag mit EIGENEN, konkreten Tätigkeiten, jeder Tag ${F.proTag}.)

✗ VERBOTEN: Platzhalter als Inhalt. Kein "…", kein "...", kein "Tätigkeit 1", kein "TODO", kein leerer String.
   Jeder entries-Eintrag ist ein vollständiger, konkreter Satz in Partizip-Form.

✗ FALSCH:  {"day":"Montag",...}                ← einzelnes Objekt
✗ FALSCH:  {"days":[…]}                        ← verschachtelt
✗ FALSCH:  ["Montag: …","Dienstag: …"]        ← Strings statt Objekten
✗ FALSCH:  [["Tätigkeit 1","Tätigkeit 2"]]    ← nur entries ohne day-Feld

Kein Markdown-Block um die Antwort (kein \`\`\`), Formatierung nur IN den Einträgen nach der Regel FORMATIERUNG. Kein Text drumherum. Antwort beginnt mit [ und endet mit ].

[SPRACHE — NICHT VERHANDELBAR]
- Jeder entries-Eintrag und jedes schoolTopic ist auf ${_zielSprache}. Kein einziger Eintrag in einer anderen Sprache.
- Der Wert von "day" bleibt trotzdem der deutsche Wochentagsname aus der Liste unten — das ist ein Schlüssel, keine Anzeige.
- 🔴 Was in [VORGABEN] steht, hat der User selbst geschrieben. Übersetze es NIEMALS und tausche seine Fachbegriffe nicht aus ("Active Directory" bleibt "Active Directory"). Seine Wortwahl bleibt erhalten; sie wird höchstens in die geforderte Schreibform gebracht.

[SCHREIBFORM — ${F.name}]
${F.stil.map(r => '- ' + r).join('\n')}
- ⚠️ Die Beispiele oben sind PLATZHALTER — übernimm sie NIEMALS wörtlich. Generiere für jeden Tag KONKRETE, UNTERSCHIEDLICHE Tätigkeiten passend zum Beruf "${profName}".
- Korrekte Fachbegriffe. Keine Einleitung, kein Fazit, keine Bewertung.${formHintBlock}

[ANTI-HALLUZINATION] Niemals erfinden: IP-Adressen, Personennamen (Herr/Frau X), Firmennamen (XY GmbH), Geldbeträge, Ticket-Nummern, konkrete Versions-/Modellnummern. Ausnahme: was unten in [VORGABEN] oder [ECHTE ZEITERFASSUNG] steht — das sind echte Angaben des Users und darf wörtlich übernommen werden.

[INHALT]
- ${mengeText}, immer hours=8 (Schultag: 8h Schule oder 6h+2h Betrieb).
- ${options.yearNum}. Lehrjahr. ${ljHint}
- Kein Tag wiederholt sich. Bleibe an Betriebstagen strikt im Beruf "${profName}" — kein bereichsfremder Inhalt. An Schultagen zählt stattdessen der Unterrichtsstoff (siehe [SCHULE]).
- Saison: ${getCurrentSeason()}${options.department ? `. Abteilung: ${options.department}` : ''}

[SCHULE] ${_hatSchule
            ? `Schultage sind EXAKT: ${_schulIdxs.map(i => DAY_NAMES[i]).join(', ')} — keine anderen Tage. Der User hat das selbst eingestellt; es ist keine Empfehlung.
${_plaene.length ? `- STUNDENPLAN DER KLASSE (verbindlich, von der Lehrkraft): ${_plaene.map(x => DAY_NAMES[x[0]] + ': ' + _planZeile(x[1])).join(' | ')}
- An diesen Tagen: isSchoolDay=true, schoolTopic = genau die Fächer des Tages aus dem Stundenplan, kommagetrennt, in dieser Reihenfolge. entries behandeln NUR Stoff aus genau diesen Fächern, in der Reihenfolge der Stunden. ✗ Kein Fach nennen oder erfinden, das an diesem Tag nicht im Stundenplan steht.
` : ''}${_ohnePlan.length ? `- ${_plaene.length ? 'Übrige Schultage (' + _ohnePlan.map(i => DAY_NAMES[i]).join(', ') + ')' : 'An diesen Schultagen'}: isSchoolDay=true (boolean), schoolTopic="<EIN konkretes Fach aus dieser Liste: ${schoolTopicsHint}>", pro Schultag ein ANDERES Fach.` : ''}
- entries eines Schultages beschreiben ausschließlich UNTERRICHT: behandelter Lernstoff, Lernfelder, Übungsaufgaben, Fachrechnen, Gruppenarbeit, Nachbereitung im Berufsschulheft. Klassenarbeiten, Tests, Schulaufgaben und Referate NUR, wenn der Azubi sie nennt — erfunden stehen sie in einem Ausbildungsnachweis, den der Ausbilder abzeichnet. Dieselbe Schreibform ${F.name} wie oben.
- "LF" mit Zahl (LF5, LF 10) heißt immer Lernfeld: schreibe "Lernfeld 5" bzw. "im Lernfeld 5", NIE "Lektion". Das Thema des Lernfelds nur nennen, wenn der Azubi es genannt hat.
- ✗ An einem Schultag verboten: Betrieb, Abteilung, Kunden, Aufträge, Werkstatt, Werkzeuge, Maschinen, Tickets, Kollegen, betriebliche Dokumentation. Wer im Betrieb war, war nicht in der Schule.
- Alle anderen Tage: isSchoolDay=false (IMMER boolean, NIEMALS null), schoolTopic=null, entries=[normale Betriebs-Tätigkeiten]`
            : `Kein Schultag diese Woche. Alle Tage: isSchoolDay=false (IMMER boolean, NIEMALS null), schoolTopic=null.`}
${options.customPrompt ? `
[VORGABEN — HÖCHSTE PRIORITÄT, überschreibt INHALT]
${options.customPrompt}

Tag-spezifische Stichpunkte (Pattern "Montag: X" / "Dienstag: Y") MÜSSEN in die entries des entsprechenden Tages eingebaut werden — nicht über die Woche verstreut.
"nur X" = wirklich nur X. "kein X" = wirklich kein X. Stichworte → IHK-Einträge im Stil oben.
` : ''}
[FACHVOKABULAR] ${prof ? `${profName} — Tools (wenn passend): ${(prof.tools || []).slice(0, 14).join(', ')}` : profName}
${trackingBlock}${aufgabenBlock}
[AUFTRAG] Genau ${options.selectedDays.length} Array-Elemente für: ${daysList}. KW ${options.calendarWeek || 'beliebig'}.`;

    return systemPrompt;
}

function _repairJSON(str) {
    // Fix literal control chars (newline, tab, CR) inside quoted strings
    let fixed = '';
    let inStr = false;
    let escaped = false;
    for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (escaped) { fixed += ch; escaped = false; continue; }
        if (ch === '\\' && inStr) { fixed += ch; escaped = true; continue; }
        if (ch === '"') { inStr = !inStr; fixed += ch; continue; }
        if (inStr) {
            if (ch === '\n') { fixed += '\\n'; continue; }
            if (ch === '\r') { fixed += '\\r'; continue; }
            if (ch === '\t') { fixed += '\\t'; continue; }
        }
        fixed += ch;
    }
    str = fixed;

    // Remove trailing commas before ] or }
    str = str.replace(/,(\s*[}\]])/g, '$1');

    // Complete truncated JSON: track unclosed brackets/braces
    const opens = [];
    inStr = false;
    escaped = false;
    for (const ch of str) {
        if (escaped) { escaped = false; continue; }
        if (ch === '\\') { escaped = true; continue; }
        if (ch === '"') { inStr = !inStr; continue; }
        if (!inStr) {
            if (ch === '[' || ch === '{') opens.push(ch);
            else if (ch === ']' || ch === '}') opens.pop();
        }
    }
    if (inStr) str += '"';
    for (let i = opens.length - 1; i >= 0; i--) {
        str += opens[i] === '[' ? ']' : '}';
    }

    return str;
}

// Schneidet den Root-Wert exakt aus: vom ersten [ oder { bis zur PASSENDEN
// Schlussklammer. Nötig weil Modelle gern ein zweites Array oder Prosa
// anhängen — ein naives lastIndexOf(']') klebt beides zu "[A][B]" zusammen
// und JSON.parse stirbt mit "non-whitespace character after JSON".
// Bleibt die Klammer offen (echte Truncation), gibt's den Rest zurück —
// _repairJSON schließt dann auf.
function _sliceRootJSON(str) {
    const a = str.indexOf('['), o = str.indexOf('{');
    const start = a === -1 ? o : (o === -1 ? a : Math.min(a, o));
    if (start === -1) return str;

    const open = str[start], close = open === '[' ? ']' : '}';
    let depth = 0, inStr = false, escaped = false;
    for (let i = start; i < str.length; i++) {
        const ch = str[i];
        if (escaped) { escaped = false; continue; }
        if (ch === '\\') { if (inStr) escaped = true; continue; }
        if (ch === '"') { inStr = !inStr; continue; }
        if (inStr) continue;
        if (ch === open) depth++;
        else if (ch === close && --depth === 0) return str.slice(start, i + 1);
    }
    return str.slice(start);
}

// Schwache Free-Modelle escapen die STRUKTUR-Quotes (\" wo " hingehört), lassen
// dabei einzelne Quotes ganz weg (`entries\:` statt `"entries":`) und hängen
// Envelope-Reste an (`"}]"}`). Das Ergebnis ist unparsebar und desynct jeden
// String-bewussten Scanner.
// NUR als Fallback benutzen (siehe Parse-Kaskade): die Normalisierung opfert
// legitime Escapes im Fließtext zugunsten einer intakten Struktur.
// Der Key-Fix ist absichtlich auf die bekannten Schema-Keys begrenzt — ein
// generisches /"(\w+):/ würde Werte wie "Thema: Netzwerk" zerlegen.
function _deEscapeStructural(str) {
    return str
        .replace(/\\(?=["':,\[\]{}])/g, '')
        .replace(/"(day|entries|hours|isSchoolDay|schoolTopic)\s*:/g, '"$1":');
}

async function generateWithCloud(professionId, options) {
    // ✦ Krank/Urlaub/Feiertag-Tage NICHT von Cloud generieren lassen — werden später injiziert.
    const _origSelectedDays = options.selectedDays || [];
    const _dayStatus = options.dayStatus || {};
    const _statusDays = _origSelectedDays.filter(d => _dayStatus[d] && DAY_STATUS_LABELS[_dayStatus[d]]);
    const _normalDays = _origSelectedDays.filter(d => !_statusDays.includes(d));

    // Alle Tage Krank/Urlaub → keine KI nötig
    if (_normalDays.length === 0 && _statusDays.length > 0) {
        const DAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
        const prof = PROFESSIONS[professionId];
        const week = {
            profession: professionId,
            professionName: state.customProfession || prof?.name || professionId,
            professionIcon: prof?.icon || bhIcon(''),
            yearNum: options.yearNum,
            umfang: options.umfang,
            form: options.form,
            calendarWeek: options.calendarWeek || getCalendarWeek(),
            department: options.department || '',
            season: getCurrentSeason(),
            timestamp: Date.now(),
            source: 'status-only',
            days: _statusDays.map(d => ({
                index: d, name: DAY_NAMES[d], entries: [], hours: _trackingHoursForDay(d) || bhSollStunden(d),
                isSchoolDay: false, schoolTopic: null, dayStatus: _dayStatus[d],
            })),
            totalHours: _statusDays.reduce((n, d) => n + (_trackingHoursForDay(d) || 8), 0),
        };
        return week;
    }

    // Aufgaben-Daten laden falls Toggle on
    const aufgabenData = options.useAufgaben ? _loadAufgabenForWeek() : null;
    // ✦ Tracking-Daten (echte Projekte/Notizen) falls Toggle on
    const trackingData = options.useTracking ? _buildTrackingPayload() : null;

    // Cloud-Call nur mit Normal-Tagen + Aufgaben-Block.
    // Schultage rausfiltern die gleichzeitig Status-Tage sind.
    const _origSchoolIdxs = Array.isArray(options.schoolDayIndices) ? options.schoolDayIndices : [];
    const _validSchoolIdxs = _origSchoolIdxs.filter(i => _normalDays.includes(i));
    const cloudOptions = {
        ...options,
        selectedDays: _normalDays,
        schoolDayIndices: _validSchoolIdxs,
        aufgabenData,
        trackingData,
    };
    const prompt = _buildCloudPrompt(professionId, cloudOptions);
    const requestBody = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
            temperature: 0.9,
            topP: 0.95,
            maxOutputTokens: 4096,
            responseMimeType: 'application/json',
        },
    };

    // Localhost UND Production gehen über den Cloudflare Worker (ai-proxy).
    // Der Worker hat CORS für localhost/127.0.0.1 erlaubt und kümmert sich
    // um OpenRouter-Übersetzung. Kein API-Key im Browser nötig.
    const fetchHeaders = {
        'Content-Type': 'application/json',
        'X-MyWorkLog-Token': 'FISI-Berichtsheft-2026',
        ...kiKopf(),
        // Nur fuer das interne Protokoll (/ki-dashboard/): Woche oder einzelner Tag.
        'X-MWL-Art': options && options.art === 'tag' ? 'tag' : 'woche',
    };

    const response = await fetch(Stufe.url(CLOUD_PROXY), {
        method: 'POST',
        headers: fetchHeaders,
        body: JSON.stringify(requestBody),
    });
    Kontingent.ausKopf(response);

    if (!response.ok) {
        const rawText = await response.text().catch(() => '(kein Body)');
        console.error(`[AIStudio] Worker ${response.status} – Raw response:`, rawText);
        let errMsg = response.statusText || String(response.status);
        let errData = null;
        try {
            errData = JSON.parse(rawText);
            errMsg = errData?.error?.message || errData?.message || errMsg;
        } catch (_) { }
        // .grund statt Textsuche: die Meldung ist auf /en/ englisch, ein
        // includes('Tageslimit') traf dort nie.
        const fehler = (msg, grund) => Object.assign(new Error(msg), { grund });
        if (response.status === 429 && errData && errData.kontingent) {
            Kontingent.erschoepft();
            throw fehler(L('Dein KI-Kontingent für heute ist aufgebraucht — morgen geht es weiter.',
                'Your AI quota for today is used up — it resets tomorrow.'), 'tageslimit');
        }
        if (response.status === 429) {
            // Retry-After (in s) unterscheidet Burst-Limit (10-Min-Window) von Tageslimit.
            const retryAfter = parseInt(response.headers.get('Retry-After') || '0', 10);
            if (retryAfter > 0 && retryAfter < 900) {
                throw fehler(L(`Burst-Limit erreicht — in ca. ${Math.ceil(retryAfter / 60)} Min wieder verfügbar.`, `Burst limit reached — available again in about ${Math.ceil(retryAfter / 60)} min.`), 'burst_limit');
            }
            throw fehler(L('Die Cloud-KI nimmt gerade keine Anfragen an — es läuft die lokale Engine.',
                'Cloud AI is not accepting requests right now — the local engine is running.'), 'burst_limit');
        }
        if (response.status === 403) throw fehler(L('Proxy nicht erreichbar (403). Worker-URL oder CORS prüfen.', 'Proxy unreachable (403). Check the worker URL or CORS.'), 'proxy_offline');
        throw new Error(`Cloud-KI Fehler (${response.status}): ${errMsg}`);
    }

    const data = await response.json();
    const textContent = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!textContent) throw new Error('Leere Antwort von Cloud-KI.');

    // Welches Modell hat geantwortet? (Worker setzt modelVersion + X-MWL-Model.)
    // X-MWL-Salvage=1 heißt: KEIN Modell lieferte sauberes JSON, der Worker gibt
    // die am wenigsten kaputte Antwort zur Client-Reparatur zurück.
    if (response.headers.get('X-MWL-Salvage') === '1') {
        console.warn(`[AIStudio] Worker-Salvage: kein Modell lieferte valides JSON (zuletzt ${data.modelVersion || '?'}) — Repair-Kaskade übernimmt.`);
    } else if (data.modelVersion) {
        console.log(`[AIStudio] Antwort von Modell: ${data.modelVersion}`);
    }

    // Parse JSON from response (may be wrapped in markdown code block)
    let jsonStr = textContent.trim();
    if (jsonStr.startsWith('```')) {
        jsonStr = jsonStr.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
    }

    // Root-Wert exakt ausschneiden (erstes [ oder { → passende Schlussklammer).
    jsonStr = _sliceRootJSON(jsonStr);

    // Pre-Fix bekannte Modell-Bugs VOR JSON.parse:
    // 1. Multi-day in einem Objekt — dup-keys werden von JSON.parse stillschweigend
    //    auf den letzten reduziert → wir verlieren 4/5 Tage. Erkennen am Pattern
    //    {"day":"Mo",…,"day":"Di",…} und in Array splitten.
    if (jsonStr.trim().startsWith('{') && (jsonStr.match(/"day"\s*:/g) || []).length > 1) {
        jsonStr = '[' + jsonStr.replace(/,\s*("day"\s*:\s*")/g, '},{$1') + ']';
        console.warn('[AIStudio] Pre-Fix: multi-day-object → array');
    }
    // (Der frühere Pre-Fix für Struktur-Quotes ist raus: er ersetzte nur \": und :\",
    //  ließ Reste wie `entries\:` stehen und erzeugte damit "Bad escaped character".
    //  Ersetzt durch die de-escape-Stufe der Parse-Kaskade unten.)

    // Parse-Kaskade — jede Stufe ein härterer Reparatur-Versuch.
    // Die de-escape-Stufen setzen bewusst auf textContent auf (nicht auf jsonStr):
    // bei kaputtem Escaping desynct der Klammer-Scanner, also erst normalisieren,
    // dann neu schneiden.
    let daysData, _parseErr = null;
    const _attempts = [
        ['direkt', () => jsonStr],
        ['repair', () => _repairJSON(jsonStr)],
        ['de-escape', () => _sliceRootJSON(_deEscapeStructural(textContent))],
        ['de-escape+repair', () => _repairJSON(_sliceRootJSON(_deEscapeStructural(textContent)))],
    ];
    for (const [_stage, _build] of _attempts) {
        try {
            daysData = JSON.parse(_build());
            if (_stage !== 'direkt') console.warn(`[AIStudio] JSON gerettet via Stufe "${_stage}".`);
            _parseErr = null;
            break;
        } catch (e) { _parseErr = e; }
    }
    if (_parseErr) {
        console.error('[AIStudio] JSON nicht reparierbar:', _parseErr.message);
        console.error('[AIStudio] Roh-Antwort des Modells (vollständig):\n' + textContent);
        throw new Error(L('Cloud-KI hat ungültiges JSON zurückgegeben. Bitte nochmals versuchen.', 'Cloud AI returned invalid JSON. Please try again.'));
    }

    // Tolerantes Parsing: kleine Modelle liefern oft EIN Objekt statt Array,
    // oder wrappen in {days:[...]}. Nur entwrappen wenn Items Day-shaped sind
    // (sonst nehmen wir Strings für Day-Objekte → "Tag X: kein Objekt"-Fehler).
    const _looksLikeDay = (x) => x && typeof x === 'object' && typeof x.day === 'string';

    // Deep-Search: durchsucht verschachtelte Objekte/Arrays nach Day-Items.
    // Hilft bei Modellen, die das Array unter unerwarteten Keys verstecken
    // (z.B. {"berichtsheft":{"woche":[...]}} oder verschachtelte JSON-Schichten).
    const _deepFindDays = (node, depth) => {
        if (depth > 4 || node == null) return [];
        if (Array.isArray(node)) {
            const direct = node.filter(_looksLikeDay);
            if (direct.length) return direct;
            for (const item of node) {
                const found = _deepFindDays(item, depth + 1);
                if (found.length) return found;
            }
            return [];
        }
        if (typeof node === 'object') {
            // Day-keyed Pattern: {"Montag":{entries:[…]}, "Dienstag":{…}}
            const dayKeyRx = /^(montag|dienstag|mittwoch|donnerstag|freitag)$/i;
            const dayKeys = Object.keys(node).filter(k => dayKeyRx.test(k));
            if (dayKeys.length >= 2) {
                console.warn('[AIStudio] Deep-Extract: day-keyed Objekt-Pattern erkannt');
                return dayKeys.map(k => {
                    const v = node[k] || {};
                    const entries = Array.isArray(v.entries) ? v.entries
                        : Array.isArray(v.eintraege) ? v.eintraege
                            : Array.isArray(v) ? v
                                : (typeof v === 'string' ? [v] : []);
                    return {
                        day: k.charAt(0).toUpperCase() + k.slice(1).toLowerCase(),
                        entries,
                        hours: typeof v.hours === 'number' ? v.hours : 8,
                        isSchoolDay: !!v.isSchoolDay,
                        schoolTopic: v.schoolTopic || null,
                    };
                });
            }
            for (const v of Object.values(node)) {
                const found = _deepFindDays(v, depth + 1);
                if (found.length) return found;
            }
        }
        return [];
    };

    if (!Array.isArray(daysData)) {
        if (daysData && typeof daysData === 'object') {
            if (Array.isArray(daysData.days) && daysData.days.length && daysData.days.every(_looksLikeDay)) daysData = daysData.days;
            else if (Array.isArray(daysData.week) && daysData.week.length && daysData.week.every(_looksLikeDay)) daysData = daysData.week;
            else if (Array.isArray(daysData.tage) && daysData.tage.length && daysData.tage.every(_looksLikeDay)) daysData = daysData.tage;
            else if (typeof daysData.day === 'string') {
                console.warn('[AIStudio] Modell lieferte EIN Objekt statt Array — wrappe');
                daysData = [daysData];
            } else {
                // Letzter Versuch: Deep-Search durch beliebig verschachtelte Struktur
                const found = _deepFindDays(daysData, 0);
                if (found.length) {
                    console.warn(`[AIStudio] Deep-Extract: ${found.length} Day-Items aus verschachtelter Struktur extrahiert`);
                    daysData = found;
                }
            }
        }
    }
    if (!Array.isArray(daysData) || daysData.length === 0) {
        // Format komplett unerkannt → Raw-Response loggen für Debug
        console.error('[AIStudio] Unbekanntes Format. Raw (500Z):', textContent.slice(0, 500));
        // Statt sofort werfen: Retry triggern (nur einmal) — vielleicht klappt der nächste Versuch
        if (!options._isRetry) {
            console.warn('[AIStudio] Retry mit explizitem Array-Hinweis');
            return generateWithCloud(professionId, {
                ...options,
                _isRetry: true,
                _retryHint: `Die letzte Antwort war kein JSON-Array sondern ein anderes Format. Die nächste Antwort MUSS exakt ein JSON-ARRAY mit ${options.selectedDays.length} Tag-Objekten sein. Format: [{"day":"Montag","entries":["…","…","…"],"hours":8,"isSchoolDay":false,"schoolTopic":null}, …]. KEIN Wrapper-Objekt, KEIN day-keyed Objekt, KEINE Erklärung — NUR das Array beginnend mit [ und endend mit ].`,
            });
        }
        throw new Error('Unerwartetes Antwort-Format von Cloud-KI.');
    }

    // Auto-Retry (genau 1x): Anzahl ODER Struktur kaputt → erneut anfragen mit explizitem Hinweis.
    // Zählt NICHT als 2. Klick im User-Rate-Limit (Pool-Schutz durch CF WAF).
    const expectedDays = _normalDays.length;
    const _isDayShaped = (x) => x && typeof x === 'object' && typeof x.day === 'string';
    const _validItems = daysData.filter(_isDayShaped).length;
    const _tooFew = daysData.length < expectedDays;
    const _wrongShape = _validItems < daysData.length;

    // Schwache Free-Modelle schreiben gern die Format-Vorlage ab statt Inhalte zu
    // liefern ("…", "...", "Tätigkeit 1"). Als Woche wertlos → wie Struktur-Fehler
    // behandeln und den Retry mit explizitem Hinweis fahren.
    const _isPlaceholder = (s) => typeof s !== 'string' ||
        bhUnterpunktText(s).replace(/[.…\s]/g, '') === '' ||
        /^(t[äa]tigkeit|aufgabe|eintrag|todo|tbd)\s*\d*$/i.test(bhUnterpunktText(s));
    const _hasPlaceholders = daysData.some(d =>
        d && Array.isArray(d.entries) && d.entries.some(_isPlaceholder));

    if ((_tooFew || _wrongShape || _hasPlaceholders) && !options._isRetry) {
        const _reason = _hasPlaceholders
            ? `Die entries enthielten Platzhalter (z.B. "…" oder "Tätigkeit 1") statt echter Tätigkeiten.`
            : _wrongShape
                ? `Items im Array waren keine vollständigen Tag-Objekte (es fehlte "day").`
                : `Antwort enthielt nur ${daysData.length} statt ${expectedDays} Tage.`;
        console.warn(`[AIStudio] Retry — ${_reason}`);
        return generateWithCloud(professionId, {
            ...options,
            _isRetry: true,
            _retryHint: `${_reason} Diesmal MUSS die Antwort ein JSON-ARRAY mit GENAU ${expectedDays} VOLLSTÄNDIGEN Tag-Objekten sein — jedes Element mit den Feldern day, entries, hours, isSchoolDay, schoolTopic. Jeder entries-Eintrag ist ein AUSGESCHRIEBENER, konkreter Satz in Partizip-Form (z.B. "Kundenanfragen im Ticketsystem erfasst und priorisiert") — NIEMALS Platzhalter wie "…", "..." oder "Tätigkeit 1".`,
        });
    }

    const DAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
    const prof = PROFESSIONS[professionId];

    // Build the same week structure as generateWeek()
    const week = {
        profession: professionId,
        professionName: state.customProfession || prof?.name || professionId,
        professionIcon: prof?.icon || bhIcon(''),
        yearNum: options.yearNum,
        umfang: options.umfang,
        form: options.form,
        calendarWeek: options.calendarWeek || getCalendarWeek(),
        department: options.department || (prof?.departments ? pickRandom(prof.departments) : ''),
        season: getCurrentSeason(),
        timestamp: Date.now(),
        source: 'cloud',
        days: [],
        totalHours: 0,
    };

    // 🔴 Welche Tage Berufsschule sind, hat der Nutzer in den Einstellungen
    // festgelegt — das ist keine Frage, die das Modell beantwortet. Es hielt
    // sich aber nicht zuverlaessig daran: mal kam isSchoolDay=false auf einem
    // gewaehlten Tag samt Betriebs-Taetigkeiten, mal ein Schultag auf einem Tag,
    // den niemand gewaehlt hatte. Beides sah in der Vorschau plausibel aus.
    // Die Wahl des Nutzers gewinnt; passt der gelieferte Text nicht dazu, baut
    // die lokale Engine den Tag neu — lieber weniger Sprachwitz als ein Tag,
    // der das Gegenteil der Einstellung behauptet.
    const _schulGewollt = new Set(_validSchoolIdxs);
    let _schulKorrigiert = 0;

    for (const dayData of daysData) {
        const dayName = dayData.day || '';
        // Das Modell soll den deutschen Namen liefern, tut es aber nicht
        // immer — auf /en/ kommt schon mal "Monday" zurueck. Ein -1 hier
        // haette den Tag stillschweigend fallen lassen.
        const _direkt = DAY_NAMES.indexOf(dayName);
        const dayIdx = _direkt >= 0
            ? _direkt
            : (PLAN_TAG_INDEX[String(dayName).trim().toLowerCase()] ?? -1);
        if (dayIdx === -1) continue;

        // Fliesstext ist EIN Absatz. Liefert das Modell trotz Prompt mehrere
        // Elemente, werden sie zusammengezogen statt als Liste durchgereicht —
        // sonst steht im Berichtsheft eine Aufzaehlung, wo Fliesstext gewaehlt war.
        let cloudEntries = Array.isArray(dayData.entries) ? bhGliederung(dayData.entries) : [];
        if (options.form === 'fliesstext' && cloudEntries.length > 1) {
            cloudEntries = [cloudEntries.map(bhUnterpunktText).map(e =>/[.!?]$/.test(e) ? e : e + '.').join(' ')];
        }

        const _sollSchule = _schulGewollt.has(dayIdx);
        const _cloudTopic = String(dayData.schoolTopic || '').trim();
        // Hat das Modell den Tag ueberhaupt als Schultag verstanden? Eines der
        // beiden Felder reicht — wer schoolTopic setzt, hat Schulstoff geschrieben,
        // auch wenn das Flag fehlt. Nur wenn BEIDE fehlen, ist der Text Betrieb.
        const _cloudSchule = !!dayData.isSchoolDay || !!_cloudTopic;
        let schoolTopic = _sollSchule ? (_cloudTopic || null) : null;

        if (_sollSchule !== _cloudSchule) {
            const _ersatz = generateDayEntries(professionId, {
                yearNum: options.yearNum,
                umfang: options.umfang,
                form: options.form,
                dayIndex: dayIdx,
                calendarWeek: options.calendarWeek,
                isSchoolDay: _sollSchule,
                season: getCurrentSeason(),
                excludePhrases: [],
                department: week.department,
                customPrompt: options.customPrompt || '',
            });
            cloudEntries = options.form === 'fliesstext'
                ? alsFliesstext(_ersatz.entries, dayName)
                : _ersatz.entries;
            schoolTopic = _ersatz.schoolTopic || null;
            _schulKorrigiert++;
        } else if (_sollSchule && !schoolTopic) {
            // Schulstoff kam, nur die Fachbezeichnung fehlt — die traegt die
            // Vorschau und das Wochenfeld, also lokal nachziehen statt leer lassen.
            schoolTopic = generateSchoolEntry(professionId, options.yearNum, options.form) || null;
        }
        // Stundenplan gewinnt immer: das Modell haelt sich nicht zuverlaessig an
        // Vorgaben (siehe oben bei den Schultagen). Das Fach im Bericht ist eine
        // Tatsache aus dem Plan, kein Vorschlag des Modells.
        const _plan = _sollSchule ? _klassenPlanFuer(dayIdx, options.calendarWeek) : null;
        if (_plan) {
            // Nennt der Text ein Schulfach, das an diesem Tag NICHT im Plan steht
            // (genau die Beschwerde: "schreibt Englisch, obwohl er nix hatte"), baut
            // die lokale Engine den Tag aus dem Plan neu. Nur das Etikett zu
            // korrigieren liesse "Englisch-Vokabeln gelernt" unter "LF5, PuG" stehen.
            const _erlaubt = _planFaecher(_plan).map(f => f.toLowerCase().split(/[^a-zäöüß0-9]+/)).flat();
            const _woerter = new Set(cloudEntries.join(' ').toLowerCase().split(/[^a-zäöüß0-9]+/));
            const _fremd = FREMDE_FAECHER.filter(w => _woerter.has(w) && !_erlaubt.includes(w));
            if (_fremd.length) {
                const _neu = generateDayEntries(professionId, {
                    yearNum: options.yearNum, umfang: options.umfang, form: options.form, dayIndex: dayIdx, calendarWeek: options.calendarWeek,
                    isSchoolDay: true, season: getCurrentSeason(), excludePhrases: [], department: week.department,
                    customPrompt: options.customPrompt || '',
                    planForDay: _planFaecher(_plan),
                });
                cloudEntries = options.form === 'fliesstext' ? alsFliesstext(_neu.entries, dayName) : _neu.entries;
                _schulKorrigiert++;
            }
            schoolTopic = _planFaecher(_plan).join(', ');
        }

        const day = {
            index: dayIdx,
            name: dayName,
            entries: cloudEntries,
            // Echte erfasste Stunden, sonst das Soll aus der Haupt-App. Die Zahl
            // des Modells zaehlt nicht: es kennt den Vertrag nicht und schreibt, was
            // das Beispiel im Prompt vorgibt (8).
            hours: _trackingHoursForDay(dayIdx) || bhSollStunden(dayIdx),
            isSchoolDay: _sollSchule,
            schoolTopic,
        };
        week.days.push(day);
        week.totalHours += day.hours;
    }

    if (_schulKorrigiert > 0) {
        console.warn(`[AIStudio] ${_schulKorrigiert} Tag(e) wichen von der Schultag-Einstellung ab — lokal neu gebaut`);
    }

    if (week.days.length === 0) {
        throw new Error(L('Keine gültigen Tage in der Cloud-KI-Antwort.', 'No valid days in the cloud AI response.'));
    }

    // Hybrid-Fallback: fehlt die KI noch Tage (z.B. Modell hat trotz Retry
    // nur 1 statt 5 Tage geliefert) → mit lokaler Engine auffüllen.
    // User bekommt dann immer eine vollständige Woche.
    const expectedDayIndices = _normalDays;
    const haveDayIndices = new Set(week.days.map(d => d.index));
    const missingDayIndices = expectedDayIndices.filter(idx => !haveDayIndices.has(idx));

    if (missingDayIndices.length > 0) {
        console.warn(`[AIStudio] KI lieferte nur ${week.days.length}/${expectedDayIndices.length} Tage — fülle ${missingDayIndices.length} Tag(e) lokal nach`);
        const season = getCurrentSeason();
        const usedSchoolSet = new Set(Array.isArray(options.schoolDayIndices) ? options.schoolDayIndices : []);

        for (const dayIdx of missingDayIndices) {
            try {
                const result = generateDayEntries(professionId, {
                    yearNum: options.yearNum,
                    umfang: options.umfang,
                    form: options.form,
                    dayIndex: dayIdx,
                    calendarWeek: options.calendarWeek,
                    isSchoolDay: usedSchoolSet.has(dayIdx),
                    season,
                    excludePhrases: [],
                    department: week.department,
                    customPrompt: options.customPrompt || '',
                });
                week.days.push({
                    index: dayIdx,
                    name: DAY_NAMES[dayIdx],
                    entries: options.form === 'fliesstext'
                        ? alsFliesstext(result.entries, DAY_NAMES[dayIdx])
                        : result.entries,
                    hours: _trackingHoursForDay(dayIdx) || bhSollStunden(dayIdx),
                    isSchoolDay: result.isSchoolDay,
                    schoolTopic: result.schoolTopic || null,
                });
                week.totalHours += _trackingHoursForDay(dayIdx) || bhSollStunden(dayIdx);
            } catch (synthErr) {
                console.error(`[AIStudio] Lokales Auffüllen für Tag ${dayIdx} fehlgeschlagen:`, synthErr);
            }
        }
        // Tage nach Wochentags-Index sortieren damit Reihenfolge stimmt
        week.days.sort((a, b) => a.index - b.index);
        // Quellen-Tag: Hybrid statt rein cloud
        week.source = 'cloud+local';
        week.partialAI = { aiDays: week.days.length - missingDayIndices.length, localDays: missingDayIndices.length };
    }

    // Lokal neu gebaute Schultage zaehlen genauso wie nachgefuellte Tage: die
    // Quellenangabe soll nicht "Cloud KI" behaupten, wo lokaler Text steht.
    if (_schulKorrigiert > 0) {
        week.source = 'cloud+local';
        const _lokal = (week.partialAI?.localDays || 0) + _schulKorrigiert;
        week.partialAI = { aiDays: Math.max(0, week.days.length - _lokal), localDays: _lokal };
    }

    // ✦ Status-Tage (Krank/Urlaub/Feiertag) am Ende injizieren + Woche sortieren
    const DAY_NAMES_2 = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
    if (_statusDays.length > 0) {
        _statusDays.forEach(d => {
            const statusHours = _trackingHoursForDay(d) || bhSollStunden(d);
            week.days.push({
                index: d,
                name: DAY_NAMES_2[d],
                entries: [],
                hours: statusHours,
                isSchoolDay: false,
                schoolTopic: null,
                dayStatus: _dayStatus[d],
            });
            week.totalHours += statusHours;
        });
        week.days.sort((a, b) => a.index - b.index);
    }

    return week;
}

return {
    verbinde, GEBRAUCHT,
    CLOUD_PROXY, RATE_LIMIT_COOLDOWN_MS, RateLimit, Kontingent, geraetId, kiKopf, Stufe, STUFEN,
    CLOUD_FORM, CLOUD_UMFANG, _buildCloudPrompt,
    _klassenPlanFuer, _planFaecher, _kwDatum,
    _repairJSON, _sliceRootJSON, _deEscapeStructural,
    generateWithCloud,
};
})();
