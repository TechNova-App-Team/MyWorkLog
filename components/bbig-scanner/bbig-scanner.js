// ═══ BBIG-SCANNER MODULE ═══

(function() {

// Self-contained HTML escaper — no dependency on global safeHTML/esc
function bbigEsc(s) {
    if (s == null) return '';
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ─── Text-Normalisierung ───
// Klein, Leerraum zusammengefasst, ü→ue, ß→ss: `\b` greift ohne /u-Flag nicht zwischen Leerzeichen
// und Umlaut, `\b(ü|ue)berfordert` liefe auf „überfordert" sonst leer. `ort` merkt sich zu jedem
// Zeichen die Stelle im Original: nur so laesst sich genau das getippte Wort im Feld markieren.
var ERSATZ = { 'ü': 'ue', 'ö': 'oe', 'ä': 'ae', 'ß': 'ss', '–': '-', '—': '-', '‘': "'", '’': "'", 'ʼ': "'", '`': "'", '´': "'", '“': '"', '”': '"', '„': '"' };
function normalisieren(roh) {
    var aus = '', ort = [];
    for (var i = 0; i < roh.length; i++) {
        var c = roh.charAt(i);
        if (/\s/.test(c)) { if (!aus || aus.charAt(aus.length - 1) === ' ') continue; c = ' '; }
        c = c.toLowerCase();
        c = ERSATZ[c] || c;
        for (var k = 0; k < c.length; k++) { aus += c.charAt(k); ort.push(i); }
    }
    return { text: aus, ort: ort };
}

// ─── Negations-Detection ───
// Schaut sich die letzten ~30 Zeichen vor dem Match an. Findet einen
// Klausel-Terminator (, . ; ! ?), schneidet alles davor weg. Triggert nur
// auf Negationen IM SELBEN Teilsatz — "kein samstag, aber sonntag rein"
// soll für sonntag NICHT als negiert gelten.
var NEGATION_RE = /\b(kein(e|er|en|es|s)?|nicht|nichts|niemals|nie|ohne|weder|noch\s+nie)\b/;
var TRANSITION_RE = /\b(aber|jedoch|trotzdem|doch|dennoch|allerdings|sondern)\b/;

// Negation nur dann auf das Keyword anwenden, wenn:
//   1. innerhalb desselben Teilsatzes (kein Komma/Punkt dazwischen)
//   2. keine Transition-Wort dazwischen (aber/jedoch/...)
//   3. höchstens 1 Wort zwischen Negation und Keyword
// Sonst bezog sich die Negation wahrscheinlich auf etwas anderes
// ("ohne Pause durchgemacht bis 22:00" → "ohne" gilt für Pause, nicht 22:00).
function isNegated(text, matchIndex) {
    if (matchIndex <= 0) return false;
    var WIN = 30;
    var start = Math.max(0, matchIndex - WIN);
    var ctx = text.slice(start, matchIndex);
    var term = ctx.match(/.*[,.;!?]\s*/);
    if (term) ctx = ctx.slice(term[0].length);
    var negMatch = ctx.match(NEGATION_RE);
    if (!negMatch) return false;
    var afterNeg = ctx.slice(negMatch.index + negMatch[0].length);
    if (TRANSITION_RE.test(afterNeg)) return false;
    var words = afterNeg.match(/\b\w+\b/g) || [];
    return words.length <= 1;
}

// ─── Frei oder gearbeitet? ───
// „Feiertag (Neujahr): keine Tätigkeiten" traegt das Berichtsheft seit v10.8.0 selbst ein, „Samstag frei"
// schreibt der Nutzer. Beides ist das Gegenteil eines Verstosses.
var FREI_RE = /\b(frei|geschlossen|urlaub|krank|nichts|keine\s+(taetigkeiten|arbeit)|day\s+off|closed|no\s+activities)\b/;
function istFrei(text) { return FREI_RE.test(text.replace(/\bnicht\s+frei\b/g, ' ')); }

// Nur gesetzliche Feiertage. Gruendonnerstag, Heiligabend und Silvester sind keine.
var FEIERTAG = '(?:feiertag(?:s|en|e)?|public\\s+holiday|neujahr(?:stag)?|new\\s+year\'?s\\s+day|heilige\\s+drei\\s+koenige|karfreitag|oster(?:n|sonntag|montag)|' +
    'maifeiertag|tag\\s+der\\s+(?:arbeit|deutschen\\s+einheit)|christi\\s+himmelfahrt|himmelfahrt|pfingst(?:en|sonntag|montag)|fronleichnam|' +
    'reformationstag|allerheiligen|buss-?\\s+und\\s+bettag|weihnachten|(?:(?:ersten?|zweiten?|1\\.|2\\.)\\s+)?weihnachts(?:feier)?tag)';
var ARBEIT = '(?:gearbeitet|arbeite(?:n|te)?|(?:not|bereitschafts|wochenend)?dienst|bereitschaft|(?:frueh|spaet|nacht)?schicht|eingesprungen|im\\s+(?:betrieb|dienst|einsatz))';
// „vor Weihnachten", „nach Neujahr": da geht es nicht um den Feiertag selbst.
var DRUMHERUM = /\b(vor|nach|bis|fuer|zu|zum|zur|ab|seit|zwischen|von|vom)(\s+(dem|den|der))?\s+$/;
var FEIERTAG_G = new RegExp('\\b' + FEIERTAG + '\\b', 'g');

// An einem Feiertag laut Kalender: steht da mehr als der Feiertag selbst?
function istArbeit(text) { return !istFrei(text) && /[a-z]{3}/.test(text.replace(FEIERTAG_G, ' ').replace(/\b(war|ist|wegen|gesetzlicher?|heute)\b/g, ' ')); }

// Severity-Reihenfolge: danger zuerst, dann warning, dann info
var SEVERITY_RANK = { danger: 0, warning: 1, info: 2 };

// ─── Rules ───
// IDs sind deckungsgleich mit den Szenarien in /pages/rechte-checker/index.html,
// damit später ein Tiefer-Link sauber andocken kann.
// containsNegation: true → die globale Negations-Prüfung wird übersprungen,
// weil das Pattern selbst eine Negation enthält (z.B. "kein urlaub").
var BBIG_RULES = [
    // ── Arbeitszeit ──
    {
        id: 'ueberstunden',
        patterns: [
            /\b(ü|ue)berstunde[ns]?\b/,
            /\bmehrarbeit\b/,
            /\bmehrstunde[ns]?\b/,
            /\b(ü|ue)[-\s]?std\b/,
            /\bextra[\s-]?stunde[ns]?\b/,
            /\bl(ä|ae)nger\s+(bleiben|geblieben|gearbeitet|arbeiten|machen|gemacht)\b/,
            /\bnicht\s+(raus|weg)\s+(gekommen|gelassen)\b/,
            /\bbis\s+(sp(ä|ae)t|abends|nachts|in\s+die\s+nacht|halb\s*\d|\d{1,2}\s*uhr\s+abends)\b/,
            /\bzwangs(ü|ue)berstunde/,
            /\b(ü|ue)berstunden\s+(angeordnet|verlangt|verordnet|aufgedr(ü|ue)ckt)/,
            /\bnachgearbeitet\b/
        ],
        severity: 'danger',
        law: '§ 17 BBiG',
        title: 'Überstunden / Mehrarbeit',
        text: 'Überstunden müssen zeitnah durch Freizeit ausgeglichen oder zusätzlich vergütet werden (§ 17 Abs. 3 BBiG). Jugendliche: max. 8 h/Tag (§ 8 JArbSchG), Volljährige max. 8 h, ausnahmsweise 10 h (§ 3 ArbZG).'
    },
    {
        id: 'long_hours',
        patterns: [
            /\b(1[0-9]|2[0-4])\s*(h\b|std\b|stunden\b)/,
            /\b(1[0-9]|2[0-4])h\b/,
            /\bmehr\s+als\s+([89]|10|11|12)\s*(h|std|stunden)\b/,
            /\blange[mnrs]?\s+tag\b/
        ],
        severity: 'danger',
        law: '§ 8 JArbSchG',
        title: 'Zu lange Arbeitszeit',
        text: 'Jugendliche dürfen max. 8 h täglich / 40 h wöchentlich arbeiten (§ 8 JArbSchG). Volljährige max. 8 h, ausnahmsweise 10 h bei Ausgleich innerhalb 6 Monaten (§ 3 ArbZG).'
    },
    {
        id: 'nachtarbeit',
        patterns: [
            /\bnacht(schicht|arbeit|dienst)\b/,
            /\bsp(ä|ae)tschicht\b/,
            /\babends\s+nach\s+(20|21|22|23)\b/,
            /\b(22|23):[0-5]\d\b/,
            /\b0[0-5]:[0-5]\d\b(?!\s*-\s*(0[6-9]|1\d|2\d))/  // nur als End-Zeit, nicht in Range
        ],
        severity: 'danger',
        law: '§ 14 JArbSchG',
        title: 'Nachtarbeit',
        text: 'Für Jugendliche unter 18 J. ist Beschäftigung zwischen 20:00 und 06:00 Uhr verboten (§ 14 JArbSchG). Ausnahmen für ältere Jugendliche im Gaststättengewerbe bis 22 Uhr, in mehrschichtigen Betrieben bis 23 Uhr.'
    },

    // ── Wochenende ──
    {
        id: 'sunday',
        patterns: [
            /\bsonntag(s|en)?\b/,
            /\bam\s+sonntag\b/,
            /\bsonntagsarbeit\b/
        ],
        nurGearbeitet: true,
        severity: 'danger',
        law: '§ 17 JArbSchG',
        title: 'Sonntagsarbeit',
        text: 'An Sonntagen dürfen Jugendliche grundsätzlich nicht beschäftigt werden (§ 17 JArbSchG). Ausnahmen nur in bestimmten Branchen (Gaststätten, Krankenhaus, Bäckerei). Ein Ausgleichstag in derselben Woche ist Pflicht.'
    },
    {
        id: 'saturday',
        patterns: [
            /\bsamstag(s|en)?\b/,
            /\bam\s+samstag\b/,
            /\bsamstagsarbeit\b/
        ],
        nurGearbeitet: true,
        severity: 'warning',
        law: '§ 16 JArbSchG',
        title: 'Samstagsarbeit',
        text: 'An Samstagen dürfen Jugendliche nicht beschäftigt werden (§ 16 JArbSchG), Ausnahmen nur in bestimmten Branchen. Volljährige: erlaubt, aber Anspruch auf 2 freie Wochentage in der Woche (§ 15 JArbSchG analog).'
    },
    {
        id: 'feiertag',
        patterns: [
            /\bfeiertags?(arbeit|dienst|schicht|bereitschaft)\b/,
            new RegExp('\\b(?:am|an|trotz)\\s+(?:(?:einem|dem|den|gesetzlichen)\\s+)*' + FEIERTAG + '\\b'),
            new RegExp('\\b' + FEIERTAG + '\\b.{0,40}?\\b' + ARBEIT + '\\b'),
            new RegExp('\\b' + ARBEIT + '\\b.{0,40}?\\b' + FEIERTAG + '\\b')
        ],
        nurGearbeitet: true,
        ausser: function(vor, wort) { return DRUMHERUM.test(vor) || new RegExp(DRUMHERUM.source.replace('$', FEIERTAG)).test(wort); },
        severity: 'danger',
        law: '§ 9 ArbZG',
        title: 'Feiertagsarbeit',
        text: 'An gesetzlichen Feiertagen ist Beschäftigung von 0–24 Uhr verboten (§ 9 ArbZG). Ausnahmen nur für definierte Branchen (Gesundheit, Verkehr, Notdienst). Bei Jugendlichen gilt § 18 JArbSchG.'
    },

    // ── Pausen ──
    {
        id: 'pause',
        patterns: [
            /\b(kein(e)?|ohne)\s+(ruhe)?pause\b/,
            /\bohnepause\b/,
            /\b(durchgemacht|durchgearbeitet|durchgepowert|durchgezogen)\b/,
            /\bdurch\s+(gemacht|gearbeitet|gezogen)\b/,
            /\bpause\s+(verweigert|gestrichen|abgelehnt|nicht\s+gem(ö|oe)glicht|verboten)\b/,
            /\bnicht(\s+mal)?\s+(zur\s+|f(ü|ue)r\s+(die|eine)\s+)?pause\b/,
            /\b(mittag(essen)?|essen)\s+(am\s+(pc|schreibtisch|arbeitsplatz)|vor\s+dem\s+pc)/,
            /\b(pause\s+(am\s+(schreibtisch|pc|arbeitsplatz)|im\s+arbeitsraum))/,
            /\b(raucherpause|zigarettenpause)\s+(abgezogen|gestrichen)/,
            /\bessen\s+w(ä|ae)hrend/,
            /\bkeine\s+zeit\s+(zum\s+)?(essen|trinken|aufstehen)/
        ],
        severity: 'danger',
        law: '§ 11 JArbSchG',
        title: 'Pausenpflicht',
        text: 'Pflicht-Pausen: mind. 30 min bei > 4,5 h (Jugendliche) / > 6 h (Volljährige), mind. 60 min bei > 6 h Jugendliche / 45 min bei > 9 h Volljährige. Pausen dürfen nicht am Anfang oder Ende liegen.',
        containsNegation: true
    },

    // ── Ausbildungspflicht ──
    {
        id: 'putzen',
        patterns: [
            /\b(klo|toilette[n]?|wc)\b[\s\w]{0,15}(putz|geputzt|reinig|gereinigt|s(ä|ae)uber|ges(ä|ae)ubert)/,
            /\blager\b[\s\w]{0,15}(aufr(ä|ae)um|aufger(ä|ae)umt|sortier|sortiert|putz|geputzt|kehren|gekehrt)/,
            /\bm(ü|ue)ll\b[\s\w]{0,15}(raus|wegbring|entsorg)/,
            /\b(b(ö|oe)den?|fenster|fliesen|werkstatt|halle|hof)\b[\s\w]{0,15}(gewischt|geputzt|gefegt|gekehrt|gesaugt|geschrubbt)/,
            /\b(geputzt|gereinigt|ges(ä|ae)ubert|aufger(ä|ae)umt|gefegt|gekehrt|gewischt|geschrubbt|gesaugt|abgewischt|abgewaschen)\b/,
            /\b(reinigungs|grund)?putzen\b/,
            /\b(reinigen|s(ä|ae)ubern|aufr(ä|ae)umen|fegen|kehren|wischen|schrubben|saugen|abwaschen|sp(ü|ue)len)\b/,
            /\b(geschirr|sp(ü|ue)lmaschine)\s+(gemacht|leer|sp(ü|ue)len|ausger(ä|ae)umt)/
        ],
        severity: 'warning',
        law: '§ 14 BBiG',
        title: 'Ausbildungsfremde Tätigkeit',
        text: 'Tätigkeiten müssen dem Ausbildungszweck dienen (§ 14 Abs. 2 BBiG). Dauerhafte ausbildungsfremde Aufgaben (Putzen, Lager, Müll, Botengänge) sind unzulässig.'
    },
    {
        id: 'privatbesorgungen',
        patterns: [
            /\bkaffee\b[\s\w]{0,20}(holen|geholt|kochen|gekocht|machen|gemacht)\b/,
            /\bkaffee\s+f(ü|ue)r\s+(den\s+|die\s+)?(chef|boss|meister)/,
            /\bw(ä|ae)sche\b[\s\w]{0,15}(holen|geholt|abgeben|abgegeben|abholen|abgeholt|bringen|gebracht)/,
            /\bpostlauf\b/,
            /\beinkauf[en]?\s+(f(ü|ue)r\s+)?(chef|boss|meister|chefin)/,
            /\bprivat(e[ns]?|sache[n]?|besorg)/,
            /\bauto\s+(waschen|gewaschen|polieren|poliert)\s+(vom|f(ü|ue)r)\s+(chef|boss)/,
            /\bbotengang\b/
        ],
        severity: 'warning',
        law: '§ 14 BBiG',
        title: 'Private Besorgungen für den Chef',
        text: 'Private Besorgungen (Kaffee holen, Wäsche, Einkauf für den Chef) sind keine Ausbildungsinhalte und dürfen nicht regelmäßig angeordnet werden (§ 14 BBiG).'
    },
    {
        id: 'eintoenig',
        patterns: [
            /\bimmer\s+das\s+(gleiche|selbe)\b/,
            /\bmonoton\b/,
            /\bstupide\b/,
            /\bnur\s+(kopier|tipp|datei[ns]?|listen|akten|abheft|sortier)/,
            /\b(eint(ö|oe)nig|langweilig|nichts\s+gelernt|nichts\s+(neues\s+)?dazugelernt)\b/,
            /\b(immer)?\s*nur\s+zuschauen\b/
        ],
        severity: 'info',
        law: '§ 14 BBiG',
        title: 'Einseitige / monotone Aufgaben',
        text: 'Die Ausbildung muss einem sachlich und zeitlich gegliederten Ausbildungsplan folgen (§ 14 Abs. 1 Nr. 1 BBiG). Reine Routinearbeiten ohne Lernfortschritt verletzen das Ausbildungsziel.'
    },
    {
        id: 'ausbilder-fehlt',
        patterns: [
            /\b(kein|ohne)\s+ausbild(er|ungsplan|ungsrahmen)/,
            /\bausbild(er|ungsbeauftragter?)\s+(fehlt|krank|nie\s+da|nicht\s+da|abwesend|in\s+urlaub)/,
            /\b(alleine|allein)\s+(gelassen|geblieben|gearbeitet|im\s+laden|im\s+betrieb|im\s+b(ü|ue)ro)/,
            /\bim\s+stich\s+gelassen\b/,
            /\bohne\s+(anleitung|einweisung|erkl(ä|ae)rung|hilfe|aufsicht|anweisung)/,
            /\bausbildungsplan\s+(fehlt|nicht\s+(eingehalten|umgesetzt|vorhanden|bekannt))/,
            /\bnie\s+(was\s+)?(gezeigt|erkl(ä|ae)rt|beigebracht)\b/,
            /\bniemand\b[\s\w]{0,20}(gezeigt|erkl(ä|ae)rt|beigebracht|geholfen|da|zust(ä|ae)ndig|hilft)\b/,
            /\bdarf\s+nicht\s+(an|bei|mit\s+zur)/
        ],
        severity: 'warning',
        law: '§ 14 Abs. 1 BBiG',
        title: 'Ausbilder / Anleitung fehlt',
        text: 'Der Ausbildende muss persönlich oder durch einen geeigneten Ausbilder die berufliche Handlungsfähigkeit vermitteln (§ 14 Abs. 1 Nr. 1 + § 28 BBiG). Alleinlassen ohne Anleitung oder ein dauerhaft abwesender Ausbilder verletzt die Ausbildungspflicht.'
    },

    // ── Urlaub ──
    {
        id: 'urlaub-gestrichen',
        patterns: [
            /\burlaub\s+(gestrichen|abgesagt|abgelehnt|verweigert|nicht\s+genehmigt|nicht\s+bekommen|gek(ü|ue)rzt)\b/,
            /\burlaubsantrag\s+(abgelehnt|verweigert|nicht\s+genehmigt)\b/,
            /\b(kein(en|e)?|keinerlei)\s+urlaub\b/,
            /\b(bekomme|kriege|hatte|hab|krieg)\s+(kein(en|e)?)\s+urlaub\b/
        ],
        severity: 'warning',
        law: '§ 19 JArbSchG / § 7 BUrlG',
        title: 'Urlaub verweigert / gestrichen',
        text: 'Urlaubswünsche sind zu berücksichtigen, sofern keine dringenden betrieblichen Belange entgegenstehen (§ 7 BUrlG). Mindesturlaub: 24 Werktage (Volljährige), 25–30 Werktage (Jugendliche je nach Alter).',
        containsNegation: true
    },
    {
        id: 'urlaub-bestimmen',
        patterns: [
            /\bbetriebsurlaub\b/,
            /\burlaub\s+(zwangs|gezwungen|aufgezwungen|vorgeschrieben)\b/,
            /\burlaub\s+wann\s+(ich|er|chef|der\s+chef)\s+(will|sage|sagt)\b/,
            /\bmuss\s+urlaub\s+nehmen\b/
        ],
        severity: 'info',
        law: '§ 7 BUrlG',
        title: 'Urlaubszeitpunkt aufgezwungen',
        text: 'Der Arbeitgeber darf den Urlaubszeitpunkt nicht einseitig vorgeben. Urlaubswünsche des Azubis sind zu berücksichtigen, soweit keine dringenden betrieblichen Belange entgegenstehen (§ 7 BUrlG).'
    },

    // ── Berufsschule ──
    {
        id: 'nach-schule-betrieb',
        patterns: [
            /\bnach\s+(der\s+)?(berufs)?schule\s+(noch\s+)?(in\s+den\s+|in\s+|im\s+)?(betrieb|rein|arbeit(en)?|b(ü|ue)ro)/,
            /\b(berufs)?schule\s+und\s+danach\s+(betrieb|arbeit)/,
            /\b(berufs)?schul.{0,15}\+\s*(betrieb|arbeit)/
        ],
        severity: 'warning',
        law: '§ 15 BBiG / § 9 JArbSchG',
        title: 'Nach der Berufsschule noch in den Betrieb',
        text: 'An einem Berufsschultag mit mehr als 5 Unterrichtsstunden (à 45 min) darf der Jugendliche nicht mehr im Betrieb beschäftigt werden (§ 9 Abs. 1 JArbSchG). Die Berufsschulzeit inkl. Pausen und Schulweg zählt als Arbeitszeit (§ 15 BBiG).'
    },
    {
        id: 'schule-nicht-angerechnet',
        patterns: [
            /\b(berufs)?schul(e|zeit|unterricht|tag).{0,25}(freizeit|nicht\s+angerechnet|nicht\s+gez(ä|ae)hlt|keine\s+arbeitszeit|abgezogen)\b/,
            /\b(berufs)?schule\s+(ist|war)\s+freizeit\b/,
            /\bschule\s+nachholen\b/
        ],
        severity: 'danger',
        law: '§ 15 BBiG',
        title: 'Berufsschulzeit nicht angerechnet',
        text: 'Berufsschulzeit inkl. Pausen und Schulweg wird vollständig auf die betriebliche Ausbildungszeit angerechnet (§ 15 BBiG). Schule darf nicht als Freizeit oder Urlaub gewertet werden.',
        containsNegation: true
    },
    {
        id: 'pruefungsfreistellung',
        patterns: [
            /\bf(ü|ue)r\s+(die\s+)?pr(ü|ue)fung\s+urlaub\b/,
            /\bpr(ü|ue)fung.{0,20}(urlaub\s+nehmen|nicht\s+frei|freizeit)\b/,
            /\btag\s+vor\s+(der\s+)?(pr(ü|ue)fung|abschlusspr(ü|ue)fung)\s+(arbeit|nicht\s+frei|im\s+betrieb)/
        ],
        severity: 'danger',
        law: '§ 15 Abs. 1+3 BBiG',
        title: 'Prüfungsfreistellung verweigert',
        text: 'Azubis sind für Prüfungen + den Werktag vor der schriftlichen Abschlussprüfung freizustellen (§ 15 Abs. 1, 3 BBiG). Vergütung läuft weiter (§ 19 Abs. 1 BBiG). Urlaubsverzehr ist unzulässig.'
    },

    // ── Vergütung ──
    {
        id: 'verguetung-niedrig',
        patterns: [
            /\b(zu\s+wenig|wenig|niedrig|gering)\s+(lohn|gehalt|verg(ü|ue)tung|geld|bezahl)/,
            /\bnicht\s+(genug|angemessen|fair)\s+(lohn|verg(ü|ue)tung|bezahlt)/,
            /\bmindestausbildungsverg(ü|ue)tung\b/,
            /\bverg(ü|ue)tung\s+(nicht|sp(ä|ae)t)\s+(gezahlt|bekommen|(ü|ue)berwiesen)/,
            /\b(lohn|gehalt)\s+(sp(ä|ae)t|nicht)\s+(da|gekommen|(ü|ue)berwiesen)/,
            /\b(weihnachts|urlaubs)geld\b[\s\w]{0,15}(verweigert|gestrichen|nicht\s+(gezahlt|bekommen)|kein(e)?|wurde\s+(gestrichen|gek(ü|ue)rzt))/,
            /\b(lohnabrechnung|gehaltsabrechnung|abrechnung)\s+(fehlt|nicht\s+bekommen|falsch|stimmt\s+nicht)\b/,
            /\b(sozialversicherung|krankenversicherung)\s+(nicht\s+angemeldet|nicht\s+gezahlt)/,
            /\b(tariflohn|tarif)\s+(unterschritten|nicht\s+eingehalten)/,
            /\bnicht\s+gestiegen\b[\s\w]{0,15}(lohn|verg(ü|ue)tung|gehalt|2\.?\s*lehrjahr|3\.?\s*lehrjahr)/
        ],
        severity: 'warning',
        law: '§ 17 BBiG',
        title: 'Vergütung zu niedrig / verspätet',
        text: 'Die Ausbildungsvergütung muss angemessen sein, mind. jährlich steigen (§ 17 BBiG) und spätestens am letzten Arbeitstag des Monats gezahlt werden (§ 18 BBiG). Mindestvergütung ist gesetzlich festgelegt.'
    },
    {
        id: 'unpaid',
        patterns: [
            /\bunbezahlt\s+(gearbeitet|geblieben|gemacht|stunden?)\b/,
            /\bumsonst\s+(gearbeitet|gemacht)\b/,
            /\bkostenlos\s+(gearbeitet|gemacht)\b/,
            /\bgratis\s+(gearbeitet|gemacht)\b/,
            /\bkein(e|en)?\s+(lohn|verg(ü|ue)tung|gehalt|geld)\s+(bekommen|erhalten|f(ü|ue)r)/
        ],
        severity: 'danger',
        law: '§ 17 BBiG',
        title: 'Unbezahlte Arbeit',
        text: 'Die Ausbildungsvergütung ist gesetzlich vorgeschrieben (§ 17 BBiG) und muss monatlich pünktlich gezahlt werden (§ 18 BBiG). Unbezahlte Arbeitsstunden sind rechtswidrig.',
        containsNegation: true
    },
    {
        id: 'arbeitsmaterial',
        patterns: [
            /\b(selbst|selber)\s+(kaufen|gekauft|bezahlen|gezahlt|besorgen|besorgt)\b.{0,30}(werkzeug|material|arbeitskleidung|fachb(u|ue)cher|literatur|sicherheits)/,
            /\beigene[ms]?\s+werkzeug\b/,
            /\bauf\s+eigene\s+kosten\b/,
            /\barbeitskleidung\s+selbst\b/
        ],
        severity: 'warning',
        law: '§ 14 Abs. 1 Nr. 3 BBiG',
        title: 'Arbeitsmaterial selbst bezahlt',
        text: 'Werkzeuge, Werkstoffe, Fachliteratur und Schutzkleidung muss der Ausbildungsbetrieb kostenlos stellen (§ 14 Abs. 1 Nr. 3 BBiG). Eine Beteiligung des Azubis ist unzulässig.'
    },

    // ── Krankheit ──
    {
        id: 'krankmeldung',
        patterns: [
            /\bkrank[\s-]?(meldung|gemeldet|geschrieben|schreibung)\b/,
            /\bau[\s-]?bescheinigung\b/,
            /\barbeitsunf(ä|ae)hig(keit)?\b/,
            /\bkrankensch(ein|reibung)\b/,
            /\b(trotz\s+krank|krank\s+(zur|auf\s+)?arbeit|krank\s+(im\s+)?betrieb|krank\s+(arbeiten|gekommen|gegangen))/,
            /\bmusste\s+krank/,
            /\b(durfte\s+nicht\s+krank|kein(en)?\s+krankenstand|krank\s+sein\s+verboten)/,
            /\b(grippe|fieber|magen[\s-]?darm|covid|corona)\b[\s\w]{0,20}(arbeiten|gearbeitet|im\s+betrieb)/
        ],
        severity: 'info',
        law: '§ 5 EntgFG',
        title: 'Krankmeldung & Attest',
        text: 'Krankheit muss unverzüglich gemeldet werden (§ 5 EntgFG). Ab dem 4. Krankheitstag (oder früher laut Vertrag) ist eine ärztliche AU vorzulegen. Lohnfortzahlung 6 Wochen (§ 3 EntgFG).'
    },
    {
        id: 'krank-kein-geld',
        patterns: [
            /\bkrank.{0,20}(kein\s+geld|nicht\s+bezahlt|kein\s+lohn|abgezogen|nicht\s+gezahlt|kein(e|en)?\s+verg(ü|ue)tung)\b/,
            /\bkrankheit.{0,15}abgezogen\b/,
            /\bbei\s+krankheit\s+kein/
        ],
        severity: 'danger',
        law: '§ 19 BBiG / § 3 EntgFG',
        title: 'Krank = kein Geld? Falsch.',
        text: 'Azubis haben Anspruch auf Fortzahlung der Vergütung für 6 Wochen Arbeitsunfähigkeit (§ 19 Abs. 1 Nr. 2 BBiG, § 3 EntgFG). Lohnabzüge bei Krankheit sind rechtswidrig.',
        containsNegation: true
    },

    // ── Kündigung ──
    {
        id: 'kuendigung-drohung',
        patterns: [
            /\b(rausgeflogen|raus\s+geflogen|geflogen|kannst\s+gehen|fliegst\s+raus|fliegst)\b/,
            /\b(k(ü|ue)ndigung|k(ü|ue)ndigen).{0,25}(droh|angedroht|gedroht|in\s+aussicht)/,
            /\bjederzeit\s+k(ü|ue)nd(igen|igung)\b/,
            /\b(noch\s+einmal\s+und\s+du|noch\s+ein\s+fehler|n(ä|ae)chstes\s+mal\s+(fliegst|kannst|bist\s+du\s+weg))/,
            /\b(such\s+dir\s+(was|nen?\s+job)|kannst\s+(direkt\s+)?gehen|raus\s+aus\s+dem\s+betrieb)/,
            /\b(jederzeit\s+ersetzen|(bist|bin|seid|sind)\s+ersetzbar|\bersetzbar\b|n(ä|ae)chsten\s+haben\s+wir\s+morgen)/,
            /\b(probezeit\s+nicht\s+(ü|ue)berstehen|ausbildung\s+(beenden|abbrechen)\s+(m(ü|ue)ssen|sollen))/
        ],
        severity: 'warning',
        law: '§ 22 BBiG',
        title: 'Kündigungs-Drohung',
        text: 'Nach der Probezeit ist eine fristlose Kündigung durch den Ausbildenden nur aus wichtigem Grund + schriftlich möglich (§ 22 Abs. 2 BBiG). Drohungen sind kein Kündigungsgrund.'
    },
    {
        id: 'probezeit',
        patterns: [
            /\bprobezeit\s+(verl(ä|ae)nger(n|t)?)\b/,
            /\bprobezeit\s+(l(ä|ae)uft\s+l(ä|ae)nger|6\s+monate|5\s+monate)\b/,
            /\bprobezeit\b/
        ],
        severity: 'info',
        law: '§ 20 BBiG',
        title: 'Probezeit',
        text: 'Die Probezeit beträgt mindestens 1, höchstens 4 Monate (§ 20 BBiG). Eine darüber hinausgehende Verlängerung ist unzulässig. Ausnahme: Unterbrechung um mehr als 1/3 (z.B. lange Krankheit).'
    },
    {
        id: 'abmahnung',
        patterns: [
            /\babmahnung\b/,
            /\bverwarnung\s+(bekommen|erhalten|schriftlich|bekam)\b/,
            /\bschriftlich(e)?\s+(r(ü|ue)ge|verwarnung)\b/
        ],
        severity: 'info',
        law: 'Arbeitsrecht',
        title: 'Abmahnung erhalten',
        text: 'Eine wirksame Abmahnung muss konkretes Fehlverhalten benennen, die verletzte Pflicht und Konsequenzen androhen. Du hast das Recht, eine Gegendarstellung in die Personalakte aufnehmen zu lassen.'
    },
    {
        id: 'aufhebungsvertrag',
        patterns: [
            /\baufhebungsvertrag\b/,
            /\baufl(ö|oe)sungsvertrag\b/,
            /\beinvernehm.{0,12}(beend|trenn|aufheb)/
        ],
        severity: 'danger',
        law: '§ 22 BBiG / § 159 SGB III',
        title: 'Aufhebungsvertrag: Vorsicht',
        text: 'Unterschreib nichts ohne Bedenkzeit. Aufhebungsverträge können zu einer Sperrzeit beim ALG (bis 12 Wochen, § 159 SGB III) führen. Hol vorher Rat bei IHK/Kammer, Gewerkschaft oder JAV.'
    },

    // ── Persönlichkeitsschutz ──
    {
        id: 'mobbing',
        patterns: [
            /\bmobbing\b/,
            /\b(gemobbt|gemobt)\b/,
            /\bschikan(e|en|iert|ier(en|t))\b/,
            /\b(ausgegrenzt|ausgrenz(en|ung)|isoliert|kalt\s*gestellt|links\s+liegen\s+gelassen|geschnitten)\b/,
            /\b(angeschrien|anschreien|angeschrieen|angebr(ü|ue)llt|anbr(ü|ue)llen|angeraunzt|angefahren)\b/,
            /\b(herabgesetzt|herabgew(ü|ue)rdigt|herabw(ü|ue)rdig|niedergemacht|kleingemacht|klein\s+gemacht)\b/,
            /\b(fertig(ge)?macht|fertig\s+(ge)?macht|kaputt\s*gemacht|nieder\s*gemacht|zerrissen|verheizt)\b/,
            /\b(ausgelacht|auslachen|lustig\s+gemacht|spott|verspottet|verh(ö|oe)hnt|verarscht|veralbert)\b/,
            /\b(blo(ß|ss)gestellt|vorgef(ü|ue)hrt|blamiert|durch\s+den\s+kakao)\b/,
            /\b(gedem(ü|ue)tigt|demut|w(ü|ue)rde\s+verletzt)\b/,
            /\b(beleidigt|beleidigung|besch(i|ie)mpft|angepampt|angepampt)\b/,
            /\b(ignorier(t|en|ung)|stumm\s+behandelt|wie\s+luft\s+behandelt|wird\s+nicht\s+gegr(ü|ue)(ß|ss)t)\b/,
            /\bs(ü|ue)ndenbock\b/,
            /\b(psychoterror|terrorisiert|drangsalier(t|en)|tyrannisier(t|en))\b/,
            /\bstell(\s+dich|\s+euch)?\s+nicht\s+so\s+an\b/,
            /\b(unter\s+druck\s+gesetzt|druck\s+(ausge(ü|ue)bt|gemacht))\b/,
            /\b(bullying|bullyen|gebully)\b/,
            /\b(angemacht|angegangen|nieder\s+gebr(ü|ue)llt)\b/,
            /\b(chef|kollege[n]?|meister)\s+(br(ü|ue)llt|schreit|pampt|rumbr(ü|ue)llt|rumschreit)/
        ],
        severity: 'danger',
        law: '§ 241 Abs. 2 BGB / § 12 AGG',
        title: 'Mobbing / Schikane',
        text: 'Der Arbeitgeber hat eine Fürsorgepflicht (§ 241 Abs. 2 BGB) und muss vor Mobbing schützen (§ 12 AGG). Dokumentiere Vorfälle mit Datum + Zeugen. Anlaufstellen: JAV, Betriebsrat, IHK, Gewerkschaft.'
    },
    {
        id: 'diskriminierung',
        patterns: [
            /\bdiskriminier(t|ung|end|enden?)\b/,
            /\brassis(mus|tisch|tische|ten)\b/,
            /\bsexis(mus|tisch|tische|t)\b/,
            /\bhomophob(ie|isch|e)?\b/,
            /\b(transphob|queerfeindlich|fremdenfeindlich)/,
            /\b(altersdiskrim|wegen\s+(meinem|deinem)?\s*alter\b)/,
            /\b(ausl(ä|ae)nder|hautfarbe|akzent|herkunft|religion|kopftuch)\b[\s\w]{0,15}(witz|witze|beleidig|verspott|abgelehnt|nicht\s+genommen|kommentar)/,
            /\b(typisch\s+(mann|frau|frauen|m(ä|ae)nner|deutsch|migrant))\b/,
            /\b(frau(en)?\s+k(ö|oe)nnen\s+(das|sowas)?\s*nicht)\b/,
            /\b(geh\s+zur(ü|ue)ck\s+in\s+dein|verpiss\s+dich)/,
            /\bbel(ä|ae)stig(t|ung|ende|t\s+worden)\b/,
            /\b(beleidigt|beleidigung|herabw(ü|ue)rdig)/,
            /\b(witze\s+(ü|ue)ber\s+(meine|mein|frauen|m(ä|ae)nner|behinder|ausl|religion))/,
            /\b(schwul|lesbisch|trans)\b[\s\w]{0,15}(witz|kommentar|beleidigt|gemobbt|geh(ä|ae)nselt)/
        ],
        severity: 'danger',
        law: '§ 7 AGG',
        title: 'Diskriminierung / Belästigung',
        text: 'Diskriminierung wegen Herkunft, Geschlecht, Religion, Behinderung, Alter oder sexueller Identität ist verboten (§ 7 AGG). Beschwerderecht beim Arbeitgeber (§ 13 AGG). Schadensersatz möglich (§ 15 AGG).'
    },
    {
        id: 'sexuelle-belaestigung',
        patterns: [
            /\bsexuelle\s+bel(ä|ae)stigung\b/,
            /\b(angefasst|angegrabscht|begrabscht|grabsch|grapsch|begrapscht)\b/,
            /\b(po|hintern|brust|busen|busens?)\b[\s\w]{0,15}(geklopft|geklatscht|ber(ü|ue)hrt|angefasst|begrapscht)/,
            /\b(anz(ü|ue)glich(e|er|en|es)?|z(ü|ue)nftig)\b[\s\w]{0,20}(bemerkung|witz|kommentar|spruch|spr(ü|ue)che|anspielung|(ü|ue)ber\s+(mein|deinen?)\s+k(ö|oe)rper)/,
            /\b(unsittliche?|unanst(ä|ae)ndige?|schmutzige?)\s+(bemerkung|witz|spruch|spr(ü|ue)che|geste|anmach)/,
            /\b(blick|gestarrt|geglotzt|ang(e)?starrt)\b[\s\w]{0,12}(busen|brust|hintern|k(ö|oe)rper)/,
            /\bsex(uelle?)?\s+(anspielung|angebot|drohung|n(ö|oe)tigung)/,
            /\b(schick\s+mir|hast\s+du\s+nackt|nacktbild|dickpic)/,
            /\b(catcall|catcalling|nachgepfiffen|hinterher\s+gepfiffen)\b/,
            /\b(dr(ü|ue)ck\s+dich|umarmt\s+gegen\s+willen)/
        ],
        severity: 'danger',
        law: '§ 3 Abs. 4 AGG',
        title: 'Sexuelle Belästigung',
        text: 'Sexuelle Belästigung am Arbeitsplatz ist verboten (§ 3 Abs. 4 AGG). Du hast Anspruch auf Schutz (§ 12 AGG), Beschwerderecht (§ 13 AGG) und kannst Schadensersatz/Schmerzensgeld einfordern (§ 15 AGG). Bei Übergriffen: Polizei + Dokumentation mit Datum/Zeugen.'
    },
    {
        id: 'stress-burnout',
        patterns: [
            /\bburn[\s-]?out\b/,
            /\b(kurz\s+vorm?\s+burnout|am\s+(absoluten\s+)?ende|ausgebrannt|am\s+limit)\b/,
            /\b(psychisch(er|en)?\s+(druck|belastung|fertig|am\s+ende)|seelisch(er)?\s+(druck|belastung))/,
            /\b(zusammenbruch|kollabiert|kollabier)/,
            /\b(panikattacke|angstattacke|panikst(ö|oe)rung|panik\s+(bekommen|gehabt))\b/,
            /\b(weinen\s+m(ü|ue)ssen|geweint|zum\s+heulen|in\s+tr(ä|ae)nen|losgeheult|heulkrampf|geheult|heul(en|st|t)?\s+(im|auf|in|aufm|aufn))/,
            /\b(schlafst(ö|oe)rung|kann\s+nicht\s+(mehr\s+)?schlafen|schlaflos|albtr(ä|ae)um)/,
            /\b(magenschmerz|kopfschmerz|kopfweh|migr(ä|ae)ne)\s+(wegen|durch|seit)/,
            /\b(ich\s+)?(kann|halt|halte|halts?)\s+(es\s+|das\s+)?nicht\s+mehr(\s+(aus|durch))?\b/,
            /\b(total|v(ö|oe)llig|komplett)?\s*(ü|ue)berforder(t|ung)\b/,
            /\b(ü|ue)berforder(t|ung)\b/,
            /\b(depressiv|depression|antidepressiva)\b/
        ],
        severity: 'danger',
        law: '§ 618 BGB / § 3 ArbSchG',
        title: 'Psychische Belastung / Fürsorgepflicht',
        text: 'Der Arbeitgeber muss Leben und Gesundheit schützen (§ 618 BGB, § 3 ArbSchG), auch psychisch. Bei dauerhaftem Druck: Gespräch mit Ausbilder, JAV/Betriebsrat, Hausarzt. Telefonseelsorge: 0800/111 0 111. Du musst da nicht alleine durch.'
    },
    {
        id: 'arbeitssicherheit',
        patterns: [
            /\bohne\s+(schutz(kleidung|brille|helm|handschuh|maske|schuhe|weste)|helm|handschuh(e|en)?|sicherheits(schuhe?|brille|gurt))\b/,
            /\b(sicherheitsbelehrung|unterweisung)\s+(fehlt|nicht\s+gemacht|nie\s+gehabt|ausgefallen)/,
            /\b(arbeitsunfall|unfall|verletzt|verletzung|verletz)\b/,
            /\b(stromschlag|verbrennung|verbrannt|geschnitten|gequetscht|gestolpert|gefallen)\b/,
            /\b(asbest|gefahrstoff|chemikalie|s(ä|ae)ure|lauge|d(ä|ae)mpfe)\b[\s\w]{0,20}(ohne|kein|ungesch(ü|ue)tzt)/,
            /\b(maschine|s(ä|ae)ge|presse|stapler)\b[\s\w]{0,15}(ohne|kein|nicht\s+eingewiesen|ohne\s+einweisung)/,
            /\b(kein|keine)\s+(erste[\s-]?hilfe|verbandskasten|notausgang|fluchtweg)\b/,
            /\bgef(ä|ae)hrlich(e|er|es)?\s+(arbeit|t(ä|ae)tigkeit|aufgabe)/
        ],
        severity: 'danger',
        law: '§ 3 ArbSchG / § 28 JArbSchG',
        title: 'Arbeitssicherheit / Schutzkleidung',
        text: 'Der Ausbildungsbetrieb muss Arbeitsschutz gewährleisten (§ 3 ArbSchG) und Schutzkleidung kostenlos stellen. Jugendliche dürfen keine gefährlichen Arbeiten ausführen (§ 22 JArbSchG). Unterweisungen sind Pflicht (§ 28 JArbSchG). Bei Unfall: D-Arzt + Dokumentation Pflicht.'
    },
    {
        id: 'arbeitszeit-manipulation',
        patterns: [
            /\b(stunden|arbeitszeit)\s+(gestrichen|geklaut|nicht\s+(erfasst|gewertet|gez(ä|ae)hlt)|abgezogen|unterschlagen)/,
            /\b(stechuhr|zeiterfassung|stempeluhr)\b[\s\w]{0,15}(manipuliert|manipulier|kaputt|nicht\s+(funktion|da)|umgangen|frisiert|gel(ö|oe)scht)/,
            /\b(schwarz(arbeit|\s+arbeiten?|\s+gearbeitet)|cash\s+auf\s+die\s+hand)\b/,
            /\b(ohne\s+(anmeldung|vertrag|stempel|aufzeichnung)|nicht\s+angemeldet)\b/,
            /\b(arbeitszeit(konto)?|gleitzeit)\s+(manipulier|frisier|gel(ö|oe)scht|versch(ö|oe)nert)/,
            /\b(minusstunden|stunden\s+abziehen|stunden\s+(unter\s+den\s+tisch|verschwinden))/
        ],
        severity: 'danger',
        law: '§ 16 ArbZG',
        title: 'Arbeitszeit-Manipulation',
        text: 'Die Arbeitszeit ist vollständig und nachvollziehbar zu erfassen (§ 16 ArbZG, EuGH C-55/18). Manipulation der Zeiterfassung, Schwarzarbeit oder das Streichen geleisteter Stunden sind rechtswidrig und können strafbar sein (§ 266a StGB bei Sozialversicherung).'
    },

    // ── Sonstiges ──
    {
        id: 'zeugnis',
        patterns: [
            /\b(arbeits|ausbildungs|abschluss)?zeugnis\b/,
            /\bschriftliche\s+beurteilung\b/
        ],
        severity: 'info',
        law: '§ 16 BBiG',
        title: 'Ausbildungszeugnis',
        text: 'Nach Beendigung der Ausbildung hast du Anspruch auf ein schriftliches Zeugnis (§ 16 BBiG) mit Angaben zu Art, Dauer und Ergebnis. Auf Verlangen qualifiziert mit Beurteilung von Verhalten und Leistung.'
    },
    {
        id: 'berichtsheft',
        patterns: [
            /\bberichtsheft\b/,
            /\bausbildungsnachweis\b/,
            /\bberichtsheft.{0,20}(zuhause|zu\s+hause|freizeit|nicht\s+w(ä|ae)hrend)/
        ],
        severity: 'info',
        law: '§ 13 BBiG',
        title: 'Berichtsheft / Ausbildungsnachweis',
        text: 'Das Berichtsheft ist während der Ausbildungszeit zu führen (§ 13 BBiG). Der Ausbildungsbetrieb muss Zeit dafür im Betrieb geben. Die Erstellung in der Freizeit ist nicht verpflichtend.'
    }
];

BBIG_RULES.forEach(function(rule) {
    rule.alle = rule.patterns.map(function(p) { return new RegExp(p.source, 'g'); });
});

var DISMISSED_ALERTS = new Set();

function bbigIsEN() { return document.documentElement.lang === 'en'; }

// Symbol nach Schweregrad statt Emoji je Regel (bis v8.0.3: 33 verschiedene
// Emojis, die je nach Betriebssystem anders aussahen). Lucide-Pfade.
var SVG_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
var SEVERITY_ICON = {
    danger:  SVG_OPEN + '<path d="M12 16h.01"/><path d="M12 8v4"/><path d="M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z"/></svg>',
    warning: SVG_OPEN + '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    info:    SVG_OPEN + '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>'
};
var SEVERITY_LABEL = { danger: 'Wichtig', warning: 'Achtung', info: 'Hinweis' };
var X_ICON = SVG_OPEN + '<path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

function updateCount(container) {
    var badge = container.querySelector('.bbig-scanner__badge');
    if (!badge) return;
    var n = container.querySelectorAll('.bbig-alert:not(.is-leaving)').length;
    badge.textContent = bbigIsEN()
        ? (n === 1 ? '1 note' : n + ' notes')
        : (n === 1 ? '1 Hinweis' : n + ' Hinweise');
}

function createScannerEl(containerId) {
    var el = document.createElement('div');
    el.className = 'bbig-scanner';
    el.id = containerId;
    el.innerHTML = '' +
        '<div class="bbig-scanner__inner">' +
            '<div class="bbig-scanner__header">' +
                '<svg class="bbig-scanner__shield" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                    '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>' +
                    '<polyline points="9 12 11 14 15 10"/>' +
                '</svg>' +
                '<span class="bbig-scanner__title">BBiG-Live-Scanner</span>' +
                '<span class="bbig-scanner__badge" aria-live="polite"></span>' +
                '<button type="button" class="bbig-scanner__dismiss-all" title="' + (bbigIsEN() ? 'Hide all' : 'Alle ausblenden') + '" aria-label="' + (bbigIsEN() ? 'Hide all' : 'Alle ausblenden') + '" onclick="bbigDismissAll(\'' + containerId + '\')">' + X_ICON + '</button>' +
            '</div>' +
            '<div class="bbig-scanner__alerts"></div>' +
            '<div class="bbig-scanner__footer">' +
                '<span class="bbig-scanner__status-text">' + (bbigIsEN()
                    ? 'Checks your text against BBiG, JArbSchG, ArbZG, AGG and BUrlG while you type. Not legal advice.'
                    : 'Prüft deinen Text beim Tippen gegen BBiG, JArbSchG, ArbZG, AGG und BUrlG. Keine Rechtsberatung.') + '</span>' +
            '</div>' +
        '</div>';
    return el;
}

// Nicht `SEVERITY_RANK[x] || 9`: danger hat Rang 0, und `0 || 9` ist 9 —
// bis v8.0.3 standen die wichtigsten Hinweise dadurch hinter den Infos.
function rank(sev) {
    return Object.prototype.hasOwnProperty.call(SEVERITY_RANK, sev) ? SEVERITY_RANK[sev] : 9;
}

// ─── Suche ───
// Ein Teil ist ein Tag (oder der ganze Text): { zeilen: [{ roh, el, tag }], tag, block, feiertag }.
// Zeile fuer Zeile, damit „frei" am Montag nicht den Dienstag entschuldigt.
function stellenInZeile(zeile) {
    var n = normalisieren(zeile.roh), treffer = [];
    BBIG_RULES.forEach(function(rule) {
        if (rule.nurGearbeitet && istFrei(n.text)) return;
        var bereiche = [];
        rule.alle.forEach(function(re) {
            re.lastIndex = 0;
            for (var m = re.exec(n.text); m; m = re.exec(n.text)) {
                if (!m[0]) { re.lastIndex++; continue; }
                if (!rule.containsNegation && isNegated(n.text, m.index)) continue;
                if (rule.ausser && rule.ausser(n.text.slice(0, m.index), m[0])) continue;
                bereiche.push([m.index, m.index + m[0].length]);
            }
        });
        // „total überfordert" und „überfordert" sind eine Stelle, nicht zwei
        bereiche.sort(function(a, b) { return a[0] - b[0] || b[1] - a[1]; });
        var letzter = null;
        bereiche.forEach(function(b) {
            if (letzter && b[0] < letzter[1]) { letzter[1] = Math.max(letzter[1], b[1]); return; }
            letzter = b;
            treffer.push({ regel: rule, b: b });
        });
    });
    return treffer.map(function(t) {
        var von = n.ort[t.b[0]], bis = n.ort[t.b[1] - 1] + 1;
        return { regel: t.regel, wort: zeile.roh.slice(von, bis), von: von, bis: bis, el: zeile.el, tag: zeile.tag };
    });
}

function stellenFinden(teile) {
    var alle = [];
    teile.forEach(function(teil) {
        var hier = [];
        teil.zeilen.forEach(function(z) { hier = hier.concat(stellenInZeile(z)); });
        // Der Tag IST ein Feiertag und es steht Arbeit drin: das zaehlt auch ohne das Wort „Feiertag".
        if (teil.feiertag && !hier.some(function(s) { return s.regel.id === 'feiertag'; })
            && teil.zeilen.some(function(z) { return istArbeit(normalisieren(z.roh).text); })) {
            hier.push({ regel: BBIG_RULES.find(function(x) { return x.id === 'feiertag'; }), wort: teil.feiertag });
        }
        hier.forEach(function(s) { s.tag = s.tag || teil.tag || ''; s.block = teil.block || null; });
        alle = alle.concat(hier);
    });
    return alle;
}

// ─── Markieren ───
// Die CSS Custom Highlight API faerbt Text, ohne das Markup anzufassen: Schreibmarke, Rueckgaengig und
// der gespeicherte Text bleiben, wie sie sind. Ein <mark> im Editor laege nach dem Speichern im Bericht.
var STELLEN = {};
function bereichVon(s) {
    if (!s.el || !s.el.isConnected) return null;
    var lauf = document.createTreeWalker(s.el, 4), ab = 0, r = document.createRange(), offen = true;
    for (var k = lauf.nextNode(); k; k = lauf.nextNode()) {
        var ende = ab + k.nodeValue.length;
        if (offen && s.von < ende) { r.setStart(k, s.von - ab); offen = false; }
        if (!offen && s.bis <= ende) { r.setEnd(k, s.bis - ab); return r; }
        ab = ende;
    }
    return null;
}
function markieren(scannerId) {
    var offen = (STELLEN[scannerId] || []).filter(function(s) { return !DISMISSED_ALERTS.has(scannerId + ':' + s.regel.id); });
    if (scannerId === 'bbigScannerBericht') {
        document.querySelectorAll('.daily-day-block').forEach(function(b) {
            var stufen = offen.filter(function(s) { return s.block === b; }).map(function(s) { return s.regel.severity; })
                .sort(function(x, y) { return rank(x) - rank(y); });
            if (stufen.length) b.dataset.bbig = stufen[0]; else delete b.dataset.bbig;
        });
    }
    if (typeof Highlight !== 'function' || !window.CSS || !CSS.highlights) return;
    Object.keys(SEVERITY_RANK).forEach(function(stufe) {
        var h = new Highlight();
        offen.forEach(function(s) { var b = s.regel.severity === stufe && bereichVon(s); if (b) h.add(b); });
        h.priority = 3 - SEVERITY_RANK[stufe];
        CSS.highlights.set('bbig-' + stufe, h);
    });
}

// Klick auf ein gefundenes Wort: hin und auswaehlen. Am Handy nur hin, sonst springt die Tastatur auf.
function springen(s) {
    var ziel = s.el || s.block;
    if (!ziel || !ziel.isConnected) return;
    var ruhig = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    ziel.scrollIntoView({ block: 'center', behavior: ruhig ? 'auto' : 'smooth' });
    var b = bereichVon(s), feld = s.el && s.el.closest('[contenteditable]');
    if (!b || !feld || (window.matchMedia && matchMedia('(pointer: coarse)').matches)) return;
    feld.focus({ preventScroll: true });
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(b);
}

// „Gefunden": je Tag eine Gruppe mit den Woertern
function stellenZeigen(el, stellen) {
    var key = stellen.map(function(s) { return s.tag + '|' + s.wort; }).join('\n');
    el._stellen = stellen;
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    el.replaceChildren((bbigIsEN() ? 'Found: ' : 'Gefunden: '));
    var tag = null, gruppe = null;
    stellen.forEach(function(s, i) {
        if (!gruppe || s.tag !== tag) {
            tag = s.tag;
            gruppe = document.createElement('span');
            gruppe.className = 'bbig-stelle';
            if (tag) gruppe.append(Object.assign(document.createElement('b'), { textContent: tag }), ' ');
            el.append(gruppe, ' ');
        }
        var mark = Object.assign(document.createElement('mark'), { textContent: s.wort });
        mark.setAttribute('translate', 'no');   // Nutzertext: auf /en/ stand sonst „Overtime“ im Kasten und „Überstunden“ im Feld
        if (!s.el && !s.block) { gruppe.append(mark, ' '); return; }
        var k = document.createElement('button');
        k.type = 'button';
        k.className = 'bbig-stelle__wort';
        k.title = bbigIsEN() ? 'Go to this spot' : 'Zur Stelle springen';
        k.append(mark);
        k.addEventListener('click', function() { springen(el._stellen[i]); });
        gruppe.append(k, ' ');
    });
}

function scanTeile(teile, scannerId) {
    var container = document.getElementById(scannerId);
    if (!container) return;

    var alertsEl = container.querySelector('.bbig-scanner__alerts');
    if (!alertsEl) return;

    var stellen = STELLEN[scannerId] = stellenFinden(teile);
    var matches = BBIG_RULES.filter(function(rule) {
        return !DISMISSED_ALERTS.has(scannerId + ':' + rule.id) && stellen.some(function(s) { return s.regel === rule; });
    }).sort(function(a, b) {
        return rank(a.severity) - rank(b.severity);
    });

    var existing = alertsEl.querySelectorAll('.bbig-alert:not(.is-leaving)');
    existing.forEach(function(el) {
        var ruleId = el.dataset.ruleId;
        var stillMatching = matches.some(function(m) { return m.id === ruleId; });
        if (!stillMatching) {
            el.classList.add('is-leaving');
            el.style.animation = 'none';
            el.style.opacity = '0';
            el.style.transform = 'translateX(8px)';
            el.style.transition = 'opacity 0.2s, transform 0.2s';
            setTimeout(function() { el.remove(); }, 200);
        }
    });

    for (var k = 0; k < matches.length; k++) {
        var match = matches[k];
        var alertEl = alertsEl.querySelector('.bbig-alert:not(.is-leaving)[data-rule-id="' + match.id + '"]');
        if (!alertEl) {
            alertEl = document.createElement('div');
            alertEl.className = 'bbig-alert bbig-alert--' + match.severity;
            alertEl.dataset.ruleId = match.id;
            alertEl.innerHTML = '' +
                '<span class="bbig-alert__icon" role="img" aria-label="' + SEVERITY_LABEL[match.severity] + '">' + (SEVERITY_ICON[match.severity] || SEVERITY_ICON.info) + '</span>' +
                '<div class="bbig-alert__body">' +
                    '<div class="bbig-alert__top">' +
                        '<span class="bbig-alert__title">' + bbigEsc(match.title) + '</span>' +
                        '<span class="bbig-alert__law">' + bbigEsc(match.law) + '</span>' +
                    '</div>' +
                    '<div class="bbig-alert__text">' + bbigEsc(match.text) + '</div>' +
                    '<div class="bbig-alert__keyword"></div>' +
                '</div>' +
                '<button type="button" class="bbig-alert__close" title="' + (bbigIsEN() ? 'Hide' : 'Ausblenden') + '" aria-label="' + (bbigIsEN() ? 'Hide' : 'Ausblenden') + '" ' +
                    'onclick="bbigDismissRule(\'' + bbigEsc(scannerId) + '\',\'' + bbigEsc(match.id) + '\',this.closest(\'.bbig-alert\'))">' + X_ICON + '</button>';
            alertsEl.appendChild(alertEl);
        }
        if (alertEl.style.order !== String(k)) alertEl.style.order = String(k);
        stellenZeigen(alertEl.querySelector('.bbig-alert__keyword'), stellen.filter(function(s) { return s.regel === match; }));
    }

    updateCount(container);
    container.classList.toggle('bbig-scanner--active', matches.length > 0);
    markieren(scannerId);
}

function scanText(rawText, scannerId) {
    scanTeile([{ zeilen: String(rawText || '').split('\n').map(function(z) { return { roh: z }; }) }], scannerId);
}

function bbigDismissRule(scannerId, ruleId, alertEl) {
    DISMISSED_ALERTS.add(scannerId + ':' + ruleId);
    markieren(scannerId);
    if (alertEl) {
        alertEl.classList.add('is-leaving');
        var host = document.getElementById(scannerId);
        if (host) updateCount(host);
        alertEl.style.transition = 'opacity 0.2s, transform 0.2s';
        alertEl.style.opacity = '0';
        alertEl.style.transform = 'translateX(8px)';
        setTimeout(function() {
            alertEl.remove();
            var container = document.getElementById(scannerId);
            if (container) {
                var hasAlerts = container.querySelector('.bbig-scanner__alerts').children.length > 0;
                container.classList.toggle('bbig-scanner--active', hasAlerts);
            }
        }, 220);
    }
}

function bbigDismissAll(scannerId) {
    var container = document.getElementById(scannerId);
    if (!container) return;
    container.querySelectorAll('.bbig-alert').forEach(function(el) {
        var ruleId = el.dataset.ruleId;
        if (ruleId) DISMISSED_ALERTS.add(scannerId + ':' + ruleId);
    });
    container.classList.remove('bbig-scanner--active');
    markieren(scannerId);
    setTimeout(function() {
        var alertsEl = container.querySelector('.bbig-scanner__alerts');
        if (alertsEl) alertsEl.innerHTML = '';
    }, 350);
}

function attachScanner(inputId, scannerId) {
    var input = document.getElementById(inputId);
    if (!input) return;

    if (!document.getElementById(scannerId)) {
        var scanner = createScannerEl(scannerId);
        input.parentNode.insertBefore(scanner, input.nextSibling);
    }

    var debounceTimer;
    // Event-Delegation auf document — überlebt DOM-Swaps
    document.addEventListener('input', function(e) {
        if (e.target.id !== inputId) return;
        clearTimeout(debounceTimer);
        var val = e.target.value;
        if (val.length === 0) {
            [].concat([].slice.call(DISMISSED_ALERTS)).forEach(function(key) {
                if (key.indexOf(scannerId + ':') === 0) DISMISSED_ALERTS.delete(key);
            });
            var el = document.getElementById(scannerId);
            if (el) el.classList.remove('bbig-scanner--active');
            return;
        }
        debounceTimer = setTimeout(function() { scanText(val, scannerId); }, 200);
    });
}

// ── Expose globals (inline-onclick braucht diese im window-Scope) ──
window.bbigDismissRule = bbigDismissRule;
window.bbigDismissAll = bbigDismissAll;

// ── Berichtsheft: Zentraler Scanner ──
// Wird von pages/berichtsheft/index.html nach Laden aufgerufen
window.initBbigBerichtsheft = function() {
    var SCANNER_ID = 'bbigScannerBericht';

    function ensureCentralScanner() {
        if (document.getElementById(SCANNER_ID)) return;
        var anchor = document.getElementById('weeklyFieldGroup')
            || (document.getElementById('reportActivities') && document.getElementById('reportActivities').parentElement)
            || document.querySelector('.form-group');
        if (!anchor) return;
        var scanner = createScannerEl(SCANNER_ID);
        anchor.parentNode.insertBefore(scanner, anchor.nextSibling);
    }

    // Gelesen wird der sichtbare Editor (.bt-feld), nicht das Feld dahinter: dort stehen **Sternchen**,
    // und nur im Editor laesst sich etwas markieren.
    function zeilenVon(ta) {
        var feld = ta._bt && ta._bt.feld;
        var zs = feld ? Array.prototype.slice.call(feld.children) : [];
        return zs.length ? zs.map(function(z) { return { roh: z.textContent, el: z }; })
            : ta.value.split('\n').map(function(z) { return { roh: z }; });
    }
    function textVon(el) { return el ? el.textContent.trim() : ''; }

    // Nur der Modus, den man sieht: der andere behaelt seinen Text, hat aber keinen Platz zum Zeigen.
    function teile() {
        var gruppe = document.getElementById('dailyFieldsGroup');
        if (gruppe && gruppe.classList.contains('active')) {
            return Array.prototype.map.call(gruppe.querySelectorAll('.daily-day-block'), function(b) {
                var ta = b.querySelector('.daily-textarea'), frei = b.querySelector('.tag-feiertag[data-sicher="1"]');
                return {
                    zeilen: ta ? zeilenVon(ta) : [],
                    tag: [textVon(b.querySelector('.day-name')), textVon(b.querySelector('.day-date'))].filter(Boolean).join(', '),
                    block: b,
                    feiertag: textVon(frei)
                };
            });
        }
        var wt = document.getElementById('reportActivities');
        if (!wt) return [];
        // Wochentext mit Tagen drin („Montag:" als Zeile oder am Anfang): bis zur Leerzeile gilt der Tag
        var tag = '', zeilen = zeilenVon(wt);
        zeilen.forEach(function(z) {
            var m = z.roh.trim().match(/^(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i);
            if (m) tag = m[0]; else if (!z.roh.trim()) tag = '';
            z.tag = tag;
        });
        return [{ zeilen: zeilen }];
    }

    var debounce, woche = '';
    function pruefen() {
        ensureCentralScanner();
        // Andere Woche: was in der letzten weggeklickt wurde, gilt hier nicht mehr
        var jetzt = ['reportWeek', 'reportDateFrom'].map(function(id) { var e = document.getElementById(id); return e ? e.value : ''; }).join('|');
        if (jetzt !== woche) {
            woche = jetzt;
            Array.from(DISMISSED_ALERTS).forEach(function(k) { if (k.indexOf(SCANNER_ID + ':') === 0) DISMISSED_ALERTS.delete(k); });
        }
        scanTeile(teile(), SCANNER_ID);
    }
    function bald() { clearTimeout(debounce); debounce = setTimeout(pruefen, 300); }

    document.addEventListener('input', function(e) {
        var t = e.target;
        if (t.id === 'reportActivities' || t.classList.contains('daily-textarea')) bald();
    });

    // Andere Woche geladen, Ansicht umgeschaltet, Text per Knopf eingesetzt: loest kein input aus. Ein
    // stehender Hinweis zeigte dann auf Text, den es nicht mehr gibt.
    if (!window.MutationObserver) return;
    var beobachter = new MutationObserver(function() {
        var el = document.getElementById(SCANNER_ID);
        if (el && el.classList.contains('bbig-scanner--active')) bald();
    });
    [['dailyFieldsContainer', { childList: true, subtree: true }], ['weeklyFieldGroup', { childList: true, subtree: true }],
        ['dailyFieldsGroup', { attributes: true, attributeFilter: ['class'] }]].forEach(function(x) {
        var el = document.getElementById(x[0]);
        if (el) beobachter.observe(el, x[1]);
    });
};

// ── Hauptseite: direkt nach DOM-Ready init ──
function initMainApp() {
    attachScanner('inpNotes', 'bbigScannerDash');
    attachScanner('editInpNotes', 'bbigScannerEdit');

    var orig = window.openEditModal;
    if (typeof orig === 'function') {
        window.openEditModal = function(id) {
            orig(id);
            setTimeout(function() { attachScanner('editInpNotes', 'bbigScannerEdit'); }, 60);
        };
    }
}

function onReady(fn) {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', fn);
    } else {
        fn();
    }
}

onReady(function() {
    if (document.getElementById('inpNotes')) {
        initMainApp();
    }
});

})();
