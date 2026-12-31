// ═══ BBIG-SCANNER MODULE ═══
// Liest mit, waehrend jemand ins Berichtsheft oder in eine Notiz schreibt, und zeigt Hinweise samt Tag und Wort.
//   bbig-verstehen.js  sagt, worum es in einer Zeile geht (Woerter, Zusammenhaenge, Uhrzeiten)
//   bbig-hinweise.js   sagt, was wir dazu schreiben (Deutsch und Englisch, Gesetz, Fall im Rechte-Checker)
// Beide laden erst, wenn jemand ein Feld anklickt. Alles laeuft auf dem Geraet, kein Text geht hinaus.

(function() {

var DATEIEN = ['/components/bbig-scanner/bbig-verstehen.js?v=6a37595f21', '/components/bbig-scanner/bbig-hinweise.js?v=33386067b5'];

function bbigEsc(s) {
    if (s == null) return '';
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
function bbigIsEN() { return document.documentElement.lang === 'en'; }
function T(de, en) { return bbigIsEN() ? en : de; }

// ─── Nachladen ───
var ladend = null;
function bereit() { return !!(window.BBIG_VERSTEHEN && window.BBIG_HINWEISE); }
function laden() {
    if (bereit()) return Promise.resolve();
    if (!ladend) {
        ladend = Promise.all(DATEIEN.map(function(pfad) {
            return new Promise(function(gut, schlecht) {
                var s = document.createElement('script');
                s.src = pfad;
                s.onload = gut;
                s.onerror = function() { s.remove(); schlecht(new Error('Laden fehlgeschlagen: ' + pfad)); };
                document.head.appendChild(s);
            });
        })).then(function() { window.BBIG_VERSTEHEN.vorwaermen(); }, function(e) { ladend = null; throw e; });   // offline: beim naechsten Tippen nochmal
    }
    return ladend;
}

// ─── Umfeld ───
var SEVERITY_RANK = { danger: 0, warning: 1, info: 2 };
function lesenJSON(schluessel, sonst) {
    try { return JSON.parse(localStorage.getItem(schluessel)) || sonst; } catch (e) { return sonst; }
}
// In der Kueche gehoert Putzen dazu, beim Baecker die Nacht: der Beruf kommt aus dem Deckblatt.
function beruf() {
    var b = lesenJSON('pdf_personal_cfg', {}).beruf;
    try { return b || localStorage.getItem('ais_app_beruf') || ''; } catch (e) { return b || ''; }
}

// „Feiertag (Neujahr): keine Tätigkeiten" traegt das Berichtsheft seit v10.8.0 selbst ein, „Samstag frei"
// schreibt der Nutzer. Beides ist das Gegenteil eines Verstosses.
var FREI_RE = /\b(frei|geschlossen|urlaub|krank|nichts|keine\s+(taetigkeiten|arbeit)|day\s+off|closed|no\s+activities)\b/;
function istFrei(text) { return FREI_RE.test(text.replace(/\bnicht\s+frei\b/g, ' ')); }
// Nur gesetzliche Feiertage. Gruendonnerstag, Heiligabend und Silvester sind keine.
var FEIERTAG_G = new RegExp('\\b(?:feiertag(?:s|en|e)?|public\\s+holiday|neujahr(?:stag)?|new\\s+year\'?s\\s+day|heilige\\s+drei\\s+koenige|karfreitag|oster(?:n|sonntag|montag)|' +
    'maifeiertag|tag\\s+der\\s+(?:arbeit|deutschen\\s+einheit)|christi\\s+himmelfahrt|himmelfahrt|pfingst(?:en|sonntag|montag)|fronleichnam|' +
    'reformationstag|allerheiligen|buss-?\\s+und\\s+bettag|weihnachten|(?:(?:ersten?|zweiten?|1\\.|2\\.)\\s+)?weihnachts(?:feier)?tag)\\b', 'g');
// An einem Feiertag laut Kalender: steht da mehr als der Feiertag selbst?
function istArbeit(text) { return !istFrei(text) && /[a-z]{3}/.test(text.replace(FEIERTAG_G, ' ').replace(/\b(war|ist|wegen|gesetzlicher?|heute)\b/g, ' ')); }
function klein(s) { return window.BBIG_VERSTEHEN.normalisieren(String(s)).text.trim(); }

// ─── „Stimmt nicht" merken ───
// Nur auf diesem Geraet. Bei harmlosen Themen gilt das Wort („gefegt"), bei Gewalt, Mobbing und Co. nur diese
// eine Zeile: „Sahne geschlagen" darf nicht dazu fuehren, dass „geschlagen" fuer immer durchgeht.
var NEIN = 'bbig_nein', NEIN_MAX = 300, ohneSpeicher = null;
function neinSchluessel(s) { return s.regel.immer || s.thema + '|' + klein(s.ganz ? s.zeile : s.wort); }
function neinListe() { if (ohneSpeicher) return ohneSpeicher; var l = lesenJSON(NEIN, []); return Array.isArray(l) ? l : []; }
function neinSchreiben(l) {
    l = l.slice(-NEIN_MAX);
    ohneSpeicher = null;
    try { if (l.length) localStorage.setItem(NEIN, JSON.stringify(l)); else localStorage.removeItem(NEIN); }
    catch (e) { ohneSpeicher = l; }   // Speicher voll oder gesperrt: gilt bis zum Neuladen
}

// ─── Hinweis zu einer Stelle ───
// „kuendigung" sagt zu „Aufhebungsvertrag" etwas anderes als zu „Abmahnung": `sonst` aus bbig-hinweise.js.
// Das Muster sieht das Wort und die Regel ohne deren Ausschluesse (-KUNDE|…).
var HINWEISE = {};
function hinweisZu(t, wort) {
    var h = window.BBIG_HINWEISE[t.thema], nr = -1;
    if (!h) return null;
    var probe = wort + ' | ' + (t.regeln || []).join(' ').split(' ').filter(function(x) { return x.charAt(0) !== '-'; }).join(' ');
    (h.sonst || []).some(function(x, i) { if (x[0].test(probe)) { nr = i; return true; } return false; });
    var id = t.thema + (nr < 0 ? '' : '-' + (nr + 1));
    if (!HINWEISE[id]) {
        var b = nr < 0 ? h : Object.assign({}, h, { oft: null, frage: null }, h.sonst[nr][1]);
        HINWEISE[id] = { id: id, thema: t.thema, severity: b.stufe, law: b.gesetz, fall: b.fall, vorfall: !!h.vorfall, oft: b.oft, frage: b.frage, de: b.de, en: b.en, passt: b.passt, immer: b.immer };
    }
    return HINWEISE[id];
}

// ─── Suche ───
// Ein Teil ist ein Tag (oder der ganze Text): { zeilen: [{ roh, el, tag }], tag, block, feiertag, schule }.
// Zeile fuer Zeile, damit „frei" am Montag nicht den Dienstag entschuldigt.
var NUR_GEARBEITET = { feiertag: 1, wochenende: 1 };
// Am Berufsschultag steht Unterricht im Feld („Mobbing besprochen"). Dort zaehlt nur, was klar den eigenen Tag meint.
var AN_SCHULTAGEN = { schule: 1, pruefung: 1, ueberstunden: 1, nachtarbeit: 1, bericht: 1 };
var EIGENES = /\b(ich|mich|mir|uns|mein\w*|chef\w*|meister\w*|ausbilder\w*|betrieb|lehrer\w*|mitschueler\w*)\b/;
// Reine Fachwoerter sind am Schultag Stoff, „wurde geschlagen" ist es nie.
var LEHRSTOFF = /\b(mobbing|gewalt\w*|\w*belaestigung\w*|diskriminierung\w*|rassismus|\w*kuendigung\w*|abmahnung\w*|aufhebungsvertr\w*|probezeit\w*|beleidigung\w*|koerperverletzung|burnout|depression\w*|\w*stress\w*)\b/;
// „Gestern frei, Sonntag gearbeitet": das „frei" gilt nur fuer seinen Satzteil. Steht dort nur der Name des Tages, zaehlt die Zeile.
function satzteilUm(roh, von, bis) {
    function grenze(i) { var c = roh.charAt(i); return /[,;!?|]/.test(c) || (c === '.' && !/\d/.test(roh.charAt(i - 1))); }
    while (von > 0 && !grenze(von - 1)) von--;
    while (bis < roh.length && !grenze(bis)) bis++;
    var teil = klein(roh.slice(von, bis));
    var rest = teil.replace(FEIERTAG_G, ' ').replace(/\b(am|an|der|den|heute|gestern|samstags?|sonntags?|sonnabends?|wochenende|saturday|sunday)\b/g, ' ');
    return /[a-z]{3}/.test(rest) ? teil : klein(roh);
}
var DEN_GANZEN_TAG = /\b((den |die )?(ganzen?|kompletten?) (tag|vormittag|nachmittag|woche|schicht)|stundenlang|taeglich|jeden tag|seit \w+ (tagen|wochen|monaten))\b/;
function stellenInZeile(zeile, umfeld) {
    var text = klein(zeile.roh), aus = [];
    if (!text) return aus;
    window.BBIG_VERSTEHEN.lesen(zeile.roh, { beruf: umfeld.beruf, leise: true }).forEach(function(t) {
        var wort = zeile.roh.slice(t.von, t.bis), h = hinweisZu(t, wort);
        if (!h) return;
        if (NUR_GEARBEITET[t.thema]) {
            var teil = satzteilUm(zeile.roh, t.von, t.bis);
            if (istFrei(teil) || (t.thema === 'feiertag' && !istArbeit(teil))) return;   // frei oder nur der Name des Feiertags
        }
        if (umfeld.schule && !AN_SCHULTAGEN[t.thema] && !EIGENES.test(text) && !(h.vorfall && !LEHRSTOFF.test(klein(wort)))) return;
        aus.push({ regel: h, thema: t.thema, frage: t.frage && !!h.frage, leise: t.leise, dauernd: DEN_GANZEN_TAG.test(text), ganz: h.vorfall || h.severity === 'danger',
            wort: wort, zeile: zeile.roh, von: t.von, bis: t.bis, el: zeile.el, tag: zeile.tag });
    });
    return aus;
}

function stellenFinden(teile) {
    if (!bereit()) return [];
    var alle = [], nein = neinListe(), b = beruf();
    teile.forEach(function(teil) {
        var hier = [];
        teil.zeilen.forEach(function(z) { hier = hier.concat(stellenInZeile(z, { beruf: b, schule: teil.schule })); });
        // Der Tag IST ein Feiertag und es steht Arbeit drin: das zaehlt auch ohne das Wort „Feiertag".
        if (teil.feiertag && !hier.some(function(s) { return s.thema === 'feiertag'; })
            && teil.zeilen.some(function(z) { return istArbeit(klein(z.roh)); })) {
            hier.push({ regel: hinweisZu({ thema: 'feiertag' }, ''), thema: 'feiertag', wort: teil.feiertag, zeile: teil.feiertag });
        }
        hier.forEach(function(s) { s.tag = s.tag || teil.tag || ''; s.block = teil.block || null; });
        alle = alle.concat(hier);
    });
    return alle.filter(function(s) { return nein.indexOf(neinSchluessel(s)) < 0; });
}

// ─── Fruehere Wochen ───
// Einmal fegen ist normal, jede Woche dreimal nicht. Gezaehlt werden Tage aus den gespeicherten Wochen der letzten
// acht Wochen VOR der offenen. Verglichen wird das Datum, nicht die Wochennummer: KW 1 kommt jedes Jahr wieder.
var ZAEHLEN = { fremdarbeit: 1, ueberstunden: 1, pause: 1, eintoenig: 1, allein: 1, privat: 1, schule: 1, nachtarbeit: 1 };
var OFT_AB = 3, LEISE_AB = 4;   // Tage in dieser und der vorigen Woche
var TAG_NR = { monday: 0, tuesday: 1, wednesday: 2, thursday: 3, friday: 4, saturday: 5, sunday: 6 };
var WOCHENTAG = { mo: 0, di: 1, tu: 1, mi: 2, we: 2, 'do': 3, th: 3, fr: 4, sa: 5, so: 6, su: 6 };
var gemerkt = null;
// Rechnet in UTC: mit Ortszeit lag der Tag oestlich von UTC+12 um einen daneben.
function tagPlus(iso, n) { var d = new Date(iso + 'T00:00:00Z'); if (isNaN(d)) return ''; d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function zeilenAus(text) { return String(text || '').split('\n').map(function(z) { return { roh: z }; }); }
// Wochentext mit Tagen drin („Montag:" als Zeile oder am Anfang): bis zur Leerzeile gilt der Tag
function tageErkennen(zeilen) {
    var tag = '';
    zeilen.forEach(function(z) {
        var m = z.roh.trim().match(/^(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i);
        if (m) tag = m[0]; else if (!z.roh.trim()) tag = '';
        z.tag = tag;
    });
    return zeilen;
}
function fruehereTage(ab) {
    if (!/^\d{4}-\d\d-\d\d$/.test(ab || '')) return [];
    var roh = '';
    try { roh = localStorage.getItem('berichtsheft_reports') || ''; } catch (e) { return []; }
    var fuer = [ab, beruf(), roh, neinListe().join('\n')];
    if (gemerkt && fuer.every(function(x, i) { return x === gemerkt.fuer[i]; })) return gemerkt.tage;
    var wochen = lesenJSON('berichtsheft_reports', []), frueh = tagPlus(ab, -56), tage = {};
    (Array.isArray(wochen) ? wochen : []).forEach(function(w) {
        if (!w || !w.dateFrom || w.dateFrom < frueh || w.dateFrom >= ab) return;
        var teile = w.mode === 'daily' && w.dailyActivities
            ? Object.keys(w.dailyActivities).map(function(t) { return { tag: tagPlus(w.dateFrom, TAG_NR[t] || 0), zeilen: zeilenAus(w.dailyActivities[t]), schule: !!(w.dailySchool && w.dailySchool[t]) }; })
            : [{ zeilen: tageErkennen(zeilenAus(w.activities)) }];
        var datiert = {};
        stellenFinden(teile).forEach(function(s) {
            if (!ZAEHLEN[s.thema] || s.frage) return;
            var tag = /^\d/.test(s.tag) ? s.tag : tagPlus(w.dateFrom, WOCHENTAG[s.tag.slice(0, 2).toLowerCase()] || 0), k = s.thema + '|' + (s.tag ? tag : 'Woche ' + tag);
            tage[k] = { thema: s.thema, tag: tag, ungenau: !s.tag, leise: s.leise && (!tage[k] || tage[k].leise) };
            if (s.tag) datiert[s.thema] = true;
        });
        // Ohne Tagesangabe kann es derselbe Tag sein wie der genannte: dann nicht doppelt zaehlen
        Object.keys(datiert).forEach(function(thema) { delete tage[thema + '|Woche ' + w.dateFrom]; });
    });
    gemerkt = { fuer: fuer, tage: Object.keys(tage).map(function(k) { return tage[k]; }) };
    return gemerkt.tage;
}

var DISMISSED_ALERTS = new Set();
var BESTAETIGT = new Set();   // „Ja" auf eine Frage: danach steht dort der volle Hinweis
var RUECK = {};               // je Kasten die Ausnahmen aus dem letzten „Stimmt nicht"
var LETZTE = {};              // je Kasten die zuletzt gelesenen Teile
var NEU_LESEN = {};           // Kaesten, die ihr Formular selbst nochmal lesen koennen
// Bei Gewalt, Mobbing und Co. gilt beides nur fuer diese Stelle: Ein zweiter Vorfall muss wieder auftauchen.
// „geschlagen" wegklicken und dann „Chef hat mich geschlagen" schreiben ist etwas Neues, deshalb zaehlt auch, ob es nur eine Frage war.
function stelleId(scannerId, s, genau) { return scannerId + ':' + s.regel.id + (s.ganz || genau ? '|' + s.tag + '|' + klein(s.wort) + (s.frage ? '?' : '') : ''); }
function vergessen(scannerId) {
    [DISMISSED_ALERTS, BESTAETIGT].forEach(function(m) { Array.from(m).forEach(function(k) { if (k.indexOf(scannerId + ':') === 0) m.delete(k); }); });
    delete RUECK[scannerId];
    delete LETZTE[scannerId];
}

// Symbol nach Schweregrad statt Emoji je Regel (bis v8.0.3: 33 verschiedene
// Emojis, die je nach Betriebssystem anders aussahen). Lucide-Pfade.
var SVG_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
var SEVERITY_ICON = {
    danger:  SVG_OPEN + '<path d="M12 16h.01"/><path d="M12 8v4"/><path d="M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z"/></svg>',
    warning: SVG_OPEN + '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    info:    SVG_OPEN + '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>'
};
var SEVERITY_LABEL = { danger: ['Wichtig', 'Important'], warning: ['Achtung', 'Warning'], info: ['Hinweis', 'Note'] };
var X_ICON = SVG_OPEN + '<path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

function updateCount(container) {
    var badge = container.querySelector('.bbig-scanner__badge');
    if (!badge) return;
    var n = container.querySelectorAll('.bbig-alert:not(.is-leaving)').length;
    badge.textContent = !n ? '' : bbigIsEN()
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
                '<button type="button" class="bbig-scanner__dismiss-all" title="' + (bbigIsEN() ? 'Hide all' : 'Alle ausblenden') + '" aria-label="' + (bbigIsEN() ? 'Hide all' : 'Alle ausblenden') + '">' + X_ICON + '</button>' +
            '</div>' +
            '<div class="bbig-scanner__alerts"></div>' +
            '<div class="bbig-scanner__footer">' +
                '<span class="bbig-scanner__status-text">' + T('Liest nur auf deinem Gerät mit, dein Text wird dafür nicht verschickt. Keine Rechtsberatung.',
                    'Reads along on your device only, your text is not sent anywhere for this. Not legal advice.') + '</span>' +
                '<button type="button" class="bbig-scanner__wieder" hidden></button>' +
            '</div>' +
        '</div>';
    el.querySelector('.bbig-scanner__wieder').addEventListener('click', function() { delete RUECK[containerId]; neinSchreiben([]); nochmal(containerId); });
    el.querySelector('.bbig-scanner__dismiss-all').addEventListener('click', function() { alleAusblenden(containerId); });
    return el;
}

// Nicht `SEVERITY_RANK[x] || 9`: danger hat Rang 0, und `0 || 9` ist 9 —
// bis v8.0.3 standen die wichtigsten Hinweise dadurch hinter den Infos.
function rank(sev) {
    return Object.prototype.hasOwnProperty.call(SEVERITY_RANK, sev) ? SEVERITY_RANK[sev] : 9;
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
    var offen = (STELLEN[scannerId] || []).filter(function(s) { return !DISMISSED_ALERTS.has(stelleId(scannerId, s)); });
    if (scannerId === 'bbigScannerBericht') {
        document.querySelectorAll('.daily-day-block').forEach(function(b) {
            var stufen = offen.filter(function(s) { return s.block === b; }).map(function(s) { return s.severity; })
                .sort(function(x, y) { return rank(x) - rank(y); });
            if (stufen.length) b.dataset.bbig = stufen[0]; else delete b.dataset.bbig;
        });
    }
    if (typeof Highlight !== 'function' || !window.CSS || !CSS.highlights) return;
    Object.keys(SEVERITY_RANK).forEach(function(stufe) {
        var h = new Highlight();
        offen.forEach(function(s) { var b = s.severity === stufe && bereichVon(s); if (b) h.add(b); });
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

// ─── Hinweis zeichnen ───
var LINK = SVG_OPEN + '<path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>';
function pfad(p) { return (bbigIsEN() ? '/en' : '') + p; }
function knopf(klasse, text) { return '<button type="button" class="bbig-alert__knopf ' + klasse + '">' + bbigEsc(text) + '</button>'; }
// Neuer Tab: Im Formular steht ungespeicherter Text.
function verweis(p, text) { return '<a class="bbig-alert__link" href="' + pfad(p) + '" target="_blank" rel="noopener">' + bbigEsc(text) + LINK + '</a>'; }

function hinweisZeichnen(h, scannerId) {
    var r = h.regel, en = bbigIsEN(), el = document.createElement('div');
    var worte = (h.frage ? r.frage : h.oft && r.oft || r)[en ? 'en' : 'de'];
    el.className = 'bbig-alert bbig-alert--' + h.severity;
    el.dataset.ruleId = r.id;
    el.dataset.fassung = h.fassung;
    el.dataset.hinweis = h.id;
    el.innerHTML = '' +
        '<span class="bbig-alert__icon" role="img" aria-label="' + SEVERITY_LABEL[h.severity][en ? 1 : 0] + '">' + (SEVERITY_ICON[h.severity] || SEVERITY_ICON.info) + '</span>' +
        '<div class="bbig-alert__body">' +
            '<div class="bbig-alert__top">' +
                '<button type="button" class="bbig-alert__title" aria-expanded="true">' + bbigEsc(worte[0]) + '</button>' +
                (h.frage ? '' : '<span class="bbig-alert__law">' + bbigEsc(r.law) + '</span>') +
            '</div>' +
            '<div class="bbig-alert__text">' + bbigEsc(worte[1]) + '</div>' +
            '<div class="bbig-alert__keyword"></div>' +
            '<div class="bbig-alert__oft" hidden></div>' +
            (r.vorfall && !h.frage && scannerId === 'bbigScannerBericht' ? '<div class="bbig-alert__privat">' +
                T('Dein Berichtsheft liest der Ausbilder mit. Was nur dich angeht, gehört ins ', 'Your trainer reads this report book. What is only your business belongs in the ') +
                verweis('/schatten-berichtsheft/', T('Schatten-Berichtsheft', 'shadow report book')) + '</div>' : '') +
            '<div class="bbig-alert__aktionen">' +
                (h.frage ? knopf('bbig-ja', T('Ja', 'Yes')) + knopf('bbig-nein', T('Nein', 'No'))
                    : (r.fall ? verweis('/rechte-checker/' + r.fall + '/', T('Was gilt genau?', 'What exactly applies?')) : '') +
                      knopf('bbig-nein', r.passt ? r.passt[en ? 1 : 0] : T('Stimmt nicht', 'Not true'))) +
            '</div>' +
        '</div>' +
        '<button type="button" class="bbig-alert__close" title="' + T('Ausblenden', 'Hide') + '" aria-label="' + T('Ausblenden', 'Hide') + '" '
            + '>' + X_ICON + '</button>';
    el.querySelector('.bbig-alert__title').addEventListener('click', function() { el.dataset.vonHand = '1'; klappen(el, el.classList.contains('is-zu')); });
    el.querySelector('.bbig-nein').addEventListener('click', function() { stimmtNicht(scannerId, el); });
    el.querySelector('.bbig-alert__close').addEventListener('click', function() { ausblenden(scannerId, el); });
    var ja = el.querySelector('.bbig-ja');
    if (ja) ja.addEventListener('click', function() { stellenVon(el).forEach(function(s) { BESTAETIGT.add(stelleId(scannerId, s, true)); }); nochmal(scannerId); });
    return el;
}

// Viele Hinweise auf einmal schoeben das Schreibfeld aus dem Bild: die ersten offen, der Rest nur mit Titel und Fundstelle.
function klappen(el, offen) {
    el.classList.toggle('is-zu', !offen);
    el.querySelector('.bbig-alert__title').setAttribute('aria-expanded', String(offen));
}
function offenBis() { return window.matchMedia && matchMedia('(max-width: 640px)').matches ? 1 : 2; }

function stellenVon(el) { return el.querySelector('.bbig-alert__keyword')._stellen || []; }

// „Stimmt nicht": merken und die Zeile zum Zuruecknehmen stehen lassen, bis die Woche wechselt oder jemand den Kasten schliesst.
// Vorher war sie beim naechsten Tastendruck weg, und ohne weiteren Hinweis mit ihr der ganze Kasten.
function stimmtNicht(scannerId, el) {
    var vorher = neinListe(), neu = stellenVon(el).map(neinSchluessel);
    RUECK[scannerId] = neu.filter(function(k, i) { return vorher.indexOf(k) < 0 && neu.indexOf(k) === i; });
    neinSchreiben(vorher.concat(RUECK[scannerId]));
    nochmal(scannerId);
    var zurueck = document.querySelector('#' + scannerId + ' .bbig-gemerkt button');
    if (zurueck) zurueck.focus({ preventScroll: true });
}
function rueckZeile(scannerId, alertsEl) {
    var zeile = alertsEl.querySelector('.bbig-gemerkt');
    if (!RUECK[scannerId]) { if (zeile) zeile.remove(); return; }
    if (zeile) return;
    zeile = document.createElement('div');
    zeile.className = 'bbig-gemerkt';
    zeile.setAttribute('role', 'status');
    zeile.append(T('Gemerkt, das melde ich hier nicht mehr. ', 'Got it, I will not flag this again. '));
    var zurueck = Object.assign(document.createElement('button'), { type: 'button', className: 'bbig-alert__knopf', textContent: T('Rückgängig', 'Undo') });
    zurueck.addEventListener('click', function() { var weg = RUECK[scannerId] || []; delete RUECK[scannerId]; neinSchreiben(neinListe().filter(function(k) { return weg.indexOf(k) < 0; })); nochmal(scannerId); });
    zeile.append(zurueck);
    alertsEl.append(zeile);
}

function nochmal(scannerId) {
    if (NEU_LESEN[scannerId]) NEU_LESEN[scannerId]();
    else if (LETZTE[scannerId]) scanTeile(LETZTE[scannerId].teile, scannerId, LETZTE[scannerId].ab);
}

// Stellen zu Hinweisen buendeln. Am selben Tag schlaegt eine Behauptung die Frage zum selben Thema, an einem anderen Tag wird eigens gefragt.
function hinweiseBauen(stellen, scannerId, ab) {
    var je = {}, frueher = fruehereTage(ab), vorWoche = ab && tagPlus(ab, -7), sicher = {};
    function offen(s) { return s.frage && !BESTAETIGT.has(stelleId(scannerId, s, true)); }
    stellen.forEach(function(s) { if (!offen(s)) sicher[s.regel.id + '|' + s.tag] = true; });
    stellen.forEach(function(s) {
        var id = s.regel.id + (offen(s) && !sicher[s.regel.id + '|' + s.tag] ? '?' : '');
        (je[id] || (je[id] = [])).push(s);
    });
    return Object.keys(je).map(function(id) {
        // „Werkstatt gefegt" allein sagt nichts. Steht auch Deutlicheres da, zaehlt nur das.
        var leise = je[id].every(function(s) { return s.leise; });
        var ss = leise ? je[id] : je[id].filter(function(s) { return !s.leise; });
        var r = ss[0].regel, alt = frueher.filter(function(x) { return x.thema === r.thema && (leise || !x.leise); });
        var h = { id: id, regel: r, frage: id.slice(-1) === '?' };
        var benannt = new Set(ss.map(function(s) { return s.tag; }));
        if (benannt.size > 1) benannt.delete('');
        var heute = benannt.size;
        h.tage = ZAEHLEN[r.thema] && ab ? heute + alt.length : 0;
        h.seit = alt.map(function(x) { return x.tag; }).sort()[0] || '';
        h.ungenau = alt.some(function(x) { return x.ungenau; });
        var zuletzt = heute + alt.filter(function(x) { return x.tag >= vorWoche; }).length;
        h.still = leise && zuletzt < LEISE_AB;
        h.oft = !leise && !!r.oft && (ss.some(function(s) { return s.dauernd; }) || zuletzt >= OFT_AB);
        h.severity = h.oft && r.oft.stufe || r.severity;
        h.fassung = h.frage ? 'frage' : h.oft ? 'oft' : 'normal';
        ss.forEach(function(s) { s.severity = h.severity; });
        h.stellen = ss.filter(function(s) { return !DISMISSED_ALERTS.has(stelleId(scannerId, s)); });
        return h;
    });
}

function scanTeile(teile, scannerId, ab) {
    var container = document.getElementById(scannerId);
    if (!container) return;
    var alertsEl = container.querySelector('.bbig-scanner__alerts');
    if (!alertsEl) return;
    LETZTE[scannerId] = { teile: teile, ab: ab };
    if (!bereit()) {
        laden().then(function() { if (LETZTE[scannerId] && LETZTE[scannerId].teile === teile) nochmal(scannerId); }, function() { /* offline und nie geladen: dann ohne Hinweise */ });
        return;
    }

    var alle = hinweiseBauen(stellenFinden(teile), scannerId, ab).filter(function(h) { return !h.still; });
    STELLEN[scannerId] = [].concat.apply([], alle.map(function(h) { return h.stellen; }));
    var matches = alle.filter(function(h) { return h.stellen.length; })
        .sort(function(a, b) { return rank(a.severity) - rank(b.severity); });

    rueckZeile(scannerId, alertsEl);
    alertsEl.querySelectorAll('.bbig-alert:not(.is-leaving)').forEach(function(el) {
        var h = matches.find(function(m) { return m.id === el.dataset.hinweis; });
        if (h && h.fassung === el.dataset.fassung) return;
        if (h || el.dataset.fassung === 'frage') { el.remove(); return; }   // Frage beantwortet oder jetzt haeufig: gleich neu zeichnen
        el.classList.add('is-leaving');
        el.style.animation = 'none';
        el.style.opacity = '0';
        el.style.transform = 'translateX(8px)';
        el.style.transition = 'opacity 0.2s, transform 0.2s';
        setTimeout(function() { el.remove(); }, 200);
    });

    matches.forEach(function(h, k) {
        var el = alertsEl.querySelector('.bbig-alert:not(.is-leaving)[data-hinweis="' + h.id + '"]');
        if (!el) { el = hinweisZeichnen(h, scannerId); alertsEl.appendChild(el); }
        if (el.style.order !== String(k)) el.style.order = String(k);
        if (!el.dataset.vonHand) klappen(el, k < offenBis());
        stellenZeigen(el.querySelector('.bbig-alert__keyword'), h.stellen);
        var oft = el.querySelector('.bbig-alert__oft');
        oft.hidden = !(h.seit && h.tage > 1);
        // Aus einem Wochentext ohne Tage kennen wir nur die Woche
        if (!oft.hidden) oft.textContent = h.ungenau
            ? T('Steht seit der Woche vom ' + datum(h.seit) + ' an mindestens ' + h.tage + ' Tagen in deinem Heft.', 'In your report book on at least ' + h.tage + ' days since the week of ' + datum(h.seit) + '.')
            : T('Steht seit dem ' + datum(h.seit) + ' an ' + h.tage + ' Tagen in deinem Heft.', 'In your report book on ' + h.tage + ' days since ' + datum(h.seit) + '.');
    });

    var wieder = container.querySelector('.bbig-scanner__wieder'), n = neinListe().length;
    if (wieder) {
        wieder.hidden = !n;
        wieder.textContent = T(n === 1 ? '1 Ausnahme zurücksetzen' : n + ' Ausnahmen zurücksetzen', n === 1 ? 'Reset 1 exception' : 'Reset ' + n + ' exceptions');
    }
    updateCount(container);
    container.classList.toggle('bbig-scanner--active', matches.length > 0 || !!RUECK[scannerId]);
    markieren(scannerId);
}
function datum(iso) { return bbigIsEN() ? iso.slice(8) + '/' + iso.slice(5, 7) : iso.slice(8) + '.' + iso.slice(5, 7) + '.'; }

function scanText(rawText, scannerId) { scanTeile([{ zeilen: zeilenAus(rawText) }], scannerId); }

// Ausblenden gilt bis zum Wechsel der Woche. Entfernt werden nur die Hinweise von jetzt: Was waehrend der
// Animation neu dazukommt, bleibt stehen.
function verschwinden(container, els, scannerId) {
    els.forEach(function(el) {
        stellenVon(el).forEach(function(s) { DISMISSED_ALERTS.add(stelleId(scannerId, s)); });
        el.classList.add('is-leaving');
        el.style.transition = 'opacity 0.2s, transform 0.2s';
        el.style.opacity = '0';
        el.style.transform = 'translateX(8px)';
    });
    updateCount(container);
    markieren(scannerId);
    setTimeout(function() {
        els.forEach(function(el) { el.remove(); });
        container.classList.toggle('bbig-scanner--active', container.querySelector('.bbig-scanner__alerts').children.length > 0);
    }, 220);
}
function ausblenden(scannerId, el) {
    var container = document.getElementById(scannerId);
    if (container) verschwinden(container, [el], scannerId);
}
function alleAusblenden(scannerId) {
    var container = document.getElementById(scannerId);
    if (!container) return;
    delete RUECK[scannerId];
    rueckZeile(scannerId, container.querySelector('.bbig-scanner__alerts'));
    verschwinden(container, Array.from(container.querySelectorAll('.bbig-alert:not(.is-leaving)')), scannerId);
}

var VERDRAHTET = {};   // openEditModal ruft attachScanner bei jedem Oeffnen auf
function attachScanner(inputId, scannerId) {
    var input = document.getElementById(inputId);
    if (!input) return;

    if (!document.getElementById(scannerId)) {
        var scanner = createScannerEl(scannerId);
        input.parentNode.insertBefore(scanner, input.nextSibling);
    }

    if (VERDRAHTET[inputId]) return;
    VERDRAHTET[inputId] = true;
    document.addEventListener('focusin', function(e) { if (e.target.id === inputId) laden().catch(function() {}); });
    var debounceTimer;
    // Event-Delegation auf document — überlebt DOM-Swaps
    document.addEventListener('input', function(e) {
        if (e.target.id !== inputId) return;
        clearTimeout(debounceTimer);
        var val = e.target.value;
        if (val.length === 0) {
            vergessen(scannerId);
            var el = document.getElementById(scannerId);
            if (el) el.classList.remove('bbig-scanner--active');
            return;
        }
        debounceTimer = setTimeout(function() { scanText(val, scannerId); }, 200);
    });
}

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
            : zeilenAus(ta.value);
    }
    function textVon(el) { return el ? el.textContent.trim() : ''; }

    // Nur der Modus, den man sieht: der andere behaelt seinen Text, hat aber keinen Platz zum Zeigen.
    function teile() {
        var gruppe = document.getElementById('dailyFieldsGroup');
        if (gruppe && gruppe.classList.contains('active')) {
            return Array.prototype.map.call(gruppe.querySelectorAll('.daily-day-block'), function(b) {
                var ta = b.querySelector('.daily-textarea'), frei = b.querySelector('.tag-feiertag[data-sicher="1"]'), schule = b.querySelector('.daily-school-input');
                return {
                    zeilen: ta ? zeilenVon(ta) : [],
                    tag: [textVon(b.querySelector('.day-name')), textVon(b.querySelector('.day-date'))].filter(Boolean).join(', '),
                    block: b,
                    schule: !!(schule && schule.checked),
                    feiertag: textVon(frei)
                };
            });
        }
        var wt = document.getElementById('reportActivities');
        if (!wt) return [];
        return [{ zeilen: tageErkennen(zeilenVon(wt)) }];
    }

    var debounce, woche = '';
    function pruefen() {
        ensureCentralScanner();
        // Andere Woche: was in der letzten weggeklickt wurde, gilt hier nicht mehr
        var jetzt = ['reportWeek', 'reportDateFrom'].map(function(id) { var e = document.getElementById(id); return e ? e.value : ''; }).join('|');
        if (jetzt !== woche) {
            woche = jetzt;
            vergessen(SCANNER_ID);
        }
        var von = document.getElementById('reportDateFrom');
        scanTeile(teile(), SCANNER_ID, von ? von.value : '');
    }
    document.addEventListener('focusin', function(e) {
        if (e.target.closest && e.target.closest('#dailyFieldsGroup, #weeklyFieldGroup')) laden().catch(function() {});
    });
    NEU_LESEN[SCANNER_ID] = pruefen;
    function bald() { clearTimeout(debounce); debounce = setTimeout(pruefen, 300); }

    document.addEventListener('input', function(e) {
        var t = e.target;
        if (t.id === 'reportActivities' || t.classList.contains('daily-textarea')) bald();
    });
    // Schultag an oder aus: derselbe Text bedeutet etwas anderes („Mobbing" als Unterrichtsthema)
    document.addEventListener('change', function(e) { if (e.target.classList && e.target.classList.contains('daily-school-input')) bald(); });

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
