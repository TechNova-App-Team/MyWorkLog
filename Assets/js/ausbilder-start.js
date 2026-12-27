// ═══ AUSBILDER START MODULE ═══
// Der erste Bildschirm von /ausbilder/ ohne Konto (#abIntro): die Blattreihe
// (Assets/js/ausbilder-blaetter.js) und das Blatt davor, das man probeweise abzeichnet.
//
// Drei Azubis, eine Reihe nach Wochen: seit September sind es je Woche drei Blaetter.
// Die Namen und Berichte sind erfunden, nichts davon geht an einen Server oder in einen Speicher.
//
// EIN Ablauf fuer Klick und Scrollen: beide spielen dieselben Animationen ab, der Klick mit der
// Uhr, das Scrollen mit der Scrollposition (einmal, danach nie wieder). Ein eigener Zeitgeber je
// Weg liefe auseinander.
(function () {
    'use strict';

    var intro = document.getElementById('abIntro');
    var kopf = intro && intro.querySelector('.abi-kopf');
    if (!kopf) return;

    // #abPass (und jeder andere Sprung auf eine Frage) soll aufgeklappt ankommen.
    function aufklappen() {
        var ziel = location.hash.length > 1 && !/=/.test(location.hash) && document.getElementById(location.hash.slice(1));
        if (ziel && ziel.tagName === 'DETAILS' && intro.contains(ziel)) { ziel.open = true; ziel.scrollIntoView(); }
    }
    window.addEventListener('hashchange', aufklappen);
    aufklappen();

    if (!window.AusbilderBlaetter || !kopf.animate) return;

    var EN = document.documentElement.lang === 'en';
    function L(de, en) { return EN ? en : de; }
    var RUHIG = matchMedia('(prefers-reduced-motion: reduce)');
    var SCHMAL = matchMedia('(max-width: 899px)');
    var KURVE = 'cubic-bezier(0.23, 1, 0.32, 1)';
    var NEIGUNG = Math.atan(0.2) * 180 / Math.PI;   // SCHRAEG aus ausbilder-blaetter.js

    var pult = kopf.querySelector('.abi-pult'), wirt = kopf.querySelector('.abi-reihe');
    var blatt = kopf.querySelector('.abi-blatt'), knopf = kopf.querySelector('.abi-probe');
    var stempel = kopf.querySelector('.abi-stempel'), fertig = kopf.querySelector('.abi-fertig');

    // ── Die drei Musterwochen ───────────────────────────────────────
    // Die erste steht als HTML in der Seite (Suchmaschine, kein JavaScript) und wird hier nur gelesen.
    function feld(name) { return blatt.querySelector('[data-b="' + name + '"]'); }
    var FELDER = ['kw', 'name', 'woche', 'beruf', 'abteilung', 'hand', 't0', 'h0', 't1', 'h1', 't2', 'h2', 't3', 'h3', 't4', 'h4'];
    var erste = {};
    FELDER.forEach(function (f) { erste[f] = feld(f).textContent; });

    function probe(name, hand, beruf, abteilung, tage) {
        var p = { kw: L('KW 50', 'Week 50'), name: name, woche: L('7.12. bis 11.12.', '7 Dec to 11 Dec'),
                  beruf: beruf, abteilung: abteilung, hand: hand };
        tage.forEach(function (t, i) { p['t' + i] = t[0]; p['h' + i] = t[1] + ' h'; });
        return p;
    }
    var PROBEN = [
        erste,
        probe('Leonie Brandt', 'L. Brandt', L('Fachinformatikerin, 2. Jahr', 'IT specialist, 2nd year'), L('IT-Service', 'IT service'), [
            [L('Switch im Lager getauscht, VLANs übernommen, Ports beschriftet', 'Replaced the switch in the warehouse, moved the VLANs, labelled the ports'), 8],
            [L('Datensicherung geprüft und eine Testdatei wiederhergestellt', 'Checked the backup and restored a test file'), 8],
            [L('Drucker der Buchhaltung per Gruppenrichtlinie verteilt', 'Rolled out the accounting printers by group policy'), 8],
            [L('Berufsschule: Subnetting, Wirtschaft und Soziales', 'Vocational school: subnetting, business and social studies'), 8],
            [L('Zwei Notebooks für neue Kollegen aufgesetzt und übergeben', 'Set up and handed over two laptops for new colleagues'), 6]
        ]),
        probe('Emre Aydın', 'E. Aydın', L('Kaufmann für Büromanagement', 'Office management clerk'), L('Buchhaltung', 'Accounting'), [
            [L('Eingangsrechnungen sachlich geprüft und zur Freigabe vorgelegt', 'Checked incoming invoices and submitted them for approval'), 8],
            [L('Berufsschule: Buchen auf Bestandskonten, Deutsch', 'Vocational school: posting to balance sheet accounts, German'), 8],
            [L('Angebote von drei Lieferanten verglichen, Übersicht erstellt', 'Compared quotes from three suppliers and prepared a summary'), 8],
            [L('Reisekosten erfasst und die Belege abgelegt', 'Recorded travel expenses and filed the receipts'), 8],
            [L('Besprechung vorbereitet und das Protokoll geschrieben', 'Prepared a meeting and wrote the minutes'), 6]
        ])
    ];
    function einsetzen(p) { FELDER.forEach(function (f) { feld(f).textContent = p[f]; }); }

    // ── Die Reihe ───────────────────────────────────────────────────
    var LEUTE = [
        { name: 'Leonie Brandt', ab: Date.UTC(2025, 8, 1) },
        { name: 'Emre Aydın', ab: Date.UTC(2026, 7, 31) },
        { name: 'Paul Nowak', ab: Date.UTC(2026, 7, 31) }
    ];
    function kalenderwoche(ms) {
        var d = new Date(ms); d.setUTCDate(d.getUTCDate() + 3);
        return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
    }
    // Gestreute, aber bei jedem Laden gleiche Zeilenlaengen
    function streu(n) { var x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }

    var alle = [], wartend = [];
    for (var mo = Date.UTC(2025, 8, 1), letzte = Date.UTC(2026, 11, 7); mo <= letzte; mo += 6048e5) {
        LEUTE.forEach(function (p, pi) {
            if (mo < p.ab) return;
            var kw = kalenderwoche(mo), id = pi + '-' + mo, n = alle.length + 1;
            var zeilen = [0, 1, 2, 3, 4].map(function (t) { return 0.45 + streu(n * 7 + t) * 0.55; });
            var st = pi === 1 && kw === 45 ? 'luecke' : 'approved';
            if (mo === letzte && pi === 2) return;   // Paul schreibt noch an dieser Woche
            if (mo === letzte || (mo === letzte - 6048e5 && pi === 2)) st = 'open';
            alle.push({ st: st, kw: kw, zeilen: zeilen, id: id, wer: p.name });
        });
    }
    // Reihenfolge des Abzeichnens = Reihenfolge der Blaetter = Reihenfolge der PROBEN
    alle.forEach(function (w) { if (w.st === 'open') wartend.push(w); });

    var reihe = null, wochen = [], dran = 0, frei = true;
    function ohneFlug() { return !reihe || RUHIG.matches; }

    // So viele Wochen, wie bei lesbarem Abstand in das Fenster passen; aeltere liegen links ausserhalb.
    function auswahl() {
        // Unter 21 % der Blattbreite zeichnet ausbilder-blaetter.js keine Schriftzeilen mehr, dann waere
        // die Reihe eine graue Wand.
        var b = (wirt.clientHeight - 10) * 0.4986;
        var n = SCHMAL.matches ? 14 : Math.floor((wirt.clientWidth - b - 6) / (b * 0.212)) + 1;
        return alle.slice(-Math.max(12, Math.min(alle.length, n)));
    }
    function stelle(w) { return wochen.indexOf(w); }
    function legen(sanft) {
        if (!reihe) return;
        wochen = auswahl();
        reihe.setzen(wochen, sanft);
        reihe.aktiv(dran < wartend.length ? stelle(wartend[dran]) : -1);
    }

    // ── Beschriftungen ──────────────────────────────────────────────
    var offen = document.createElement('p'), zettel = document.createElement('p');
    offen.className = 'abi-offen'; offen.setAttribute('role', 'status');
    zettel.className = 'abi-zettel'; zettel.setAttribute('aria-hidden', 'true');
    function zaehlen() {
        var n = wartend.length - dran;
        offen.textContent = n > 1 ? L((n === 3 ? 'Drei' : 'Zwei') + ' Wochen warten auf Sie', (n === 3 ? 'Three' : 'Two') + ' weeks are waiting for you')
            : n === 1 ? L('Eine Woche wartet auf Sie', 'One week is waiting for you') : '';
    }
    function zustand(w) {
        return w.st === 'open' ? L('wartet auf Sie', 'waiting for you') : w.st === 'luecke' ? L('fehlt', 'missing')
            : L('abgezeichnet', 'signed off');
    }
    var gezeigt = -1;
    function zeigen(clientX) {
        if (!reihe) return;
        var i = clientX === null || !frei ? -1 : reihe.treffer(clientX);
        var o = i >= 0 && reihe.ort(i);
        if (!o) i = -1;
        if (i === gezeigt) return;
        gezeigt = i;
        reihe.zeigen(i);
        zettel.classList.toggle('is-da', i >= 0);
        if (i < 0) return;
        var w = wochen[i], k = pult.getBoundingClientRect();
        zettel.textContent = L('KW ', 'Week ') + w.kw + ', ' + w.wer + ', ' + zustand(w);
        var platz = kopf.clientWidth - zettel.offsetWidth - 12;
        zettel.style.transform = 'translateX(' + Math.max(12, Math.min(platz, o.ziel - k.left)) + 'px)';
    }

    // ── Der Ablauf ──────────────────────────────────────────────────
    // Lage des Blatts in der Reihe, bezogen auf seinen Ruheplatz. Gerechnet wird im Dokument und
    // nicht im Fenster: am Handy scrollt die Seite waehrend des Flugs.
    function platzIn(i, hoeher) {
        var o = reihe.ort(i), w = wirt.getBoundingClientRect();
        if (!o || !blatt.offsetWidth || !blatt.offsetHeight) return RUHE;
        var x = o.ziel - w.left + wirt.offsetLeft - blatt.offsetLeft, y = o.y - w.top + wirt.offsetTop - blatt.offsetTop;
        return 'translate(' + x + 'px,' + (y - (hoeher || 0) * o.h) + 'px) skewY(' + -NEIGUNG + 'deg) scale(' +
            o.b / blatt.offsetWidth + ',' + o.h / blatt.offsetHeight + ')';
    }
    var RUHE = 'translate(0px,0px) skewY(0deg) scale(1,1)';
    var DAUER = 850, spiel = null;

    function bereiten() {
        var i = stelle(wartend[dran]);
        var teile = [
            // Der Stempel setzt auf, das Blatt bleibt kurz liegen, geht ueber seinen Platz und wird eingesteckt.
            stempel.animate([
                { opacity: 0, transform: 'rotate(-11deg) scale(1.55)', offset: 0, easing: KURVE },
                { opacity: 1, transform: 'rotate(-7deg) scale(1)', offset: 0.21 },
                { opacity: 1, transform: 'rotate(-7deg) scale(1)', offset: 1 }
            ], { duration: DAUER, fill: 'both' }),
            knopf.animate([{ opacity: 1, offset: 0 }, { opacity: 0, offset: 0.09 }, { opacity: 0, offset: 1 }], { duration: DAUER, fill: 'both' }),
            blatt.animate([
                { transform: RUHE, offset: 0 },
                { transform: RUHE, offset: 0.47, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' },
                { transform: platzIn(i, 0.32), offset: 0.81, easing: KURVE },
                { transform: platzIn(i, 0), offset: 1 }
            ], { duration: DAUER, fill: 'both' })
        ];
        teile.forEach(function (a) { a.pause(); });
        return teile;
    }
    function abraeumen() { if (spiel) spiel.forEach(function (a) { a.cancel(); }); spiel = null; }

    function ablegen() {
        var w = wartend[dran], von = platzInSicher(stelle(w));
        w.st = 'approved'; dran++;
        legen(false); zaehlen();
        abraeumen();
        if (dran >= wartend.length) { schluss(von); return; }
        if (ohneFlug()) { einsetzen(PROBEN[dran]); frei = true; return; }
        // Das abgelegte Blatt loest sich in die Reihe auf, dann kommt das naechste aus seinem Platz nach vorn.
        blatt.animate([{ transform: von, opacity: 1 }, { transform: von, opacity: 0 }], { duration: 90, fill: 'forwards' });
        setTimeout(function () {
            einsetzen(PROBEN[dran]);
            blatt.getAnimations().forEach(function (a) { a.cancel(); });
            blatt.animate([{ transform: platzIn(stelle(wartend[dran]), 0) }, { transform: RUHE }], { duration: 290, easing: KURVE })
                .onfinish = function () { frei = true; };
        }, 200);
    }
    function platzInSicher(i) { return ohneFlug() ? RUHE : platzIn(i, 0); }

    function schluss(von) {
        var fokus = document.activeElement === knopf;
        function zeigenFertig() {
            blatt.style.visibility = 'hidden';
            fertig.hidden = false;
            if (fokus) fertig.focus({ preventScroll: true });
            frei = true;
        }
        if (ohneFlug()) { zeigenFertig(); return; }
        blatt.animate([{ transform: von, opacity: 1 }, { transform: von, opacity: 0 }], { duration: 90 }).onfinish = zeigenFertig;
    }

    function abzeichnen() {
        if (!frei && !spiel) return;
        if (dran >= wartend.length) return;
        vonSelbst(false);
        zeigen(null);
        frei = false;
        // Am Handy liegt die Reihe unter der Kante: so weit holen, dass man das Blatt ankommen sieht.
        var tief = wirt.getBoundingClientRect().bottom - window.innerHeight;
        if (reihe && tief > 0) window.scrollBy({ top: tief + 8, behavior: RUHIG.matches ? 'auto' : 'smooth' });
        if (ohneFlug()) { ablegen(); return; }
        if (!spiel) spiel = bereiten();
        spiel.forEach(function (a) { a.play(); });
        spiel[2].onfinish = ablegen;
    }

    function vonVorn() {
        wartend.forEach(function (w) { w.st = 'open'; });
        dran = 0;
        einsetzen(PROBEN[0]);
        fertig.hidden = true;
        blatt.style.visibility = '';
        legen(false); zaehlen();
        knopf.focus({ preventScroll: true });
        if (!ohneFlug()) blatt.animate([{ transform: platzIn(stelle(wartend[0]), 0) }, { transform: RUHE }], { duration: 290, easing: KURVE });
    }

    // ── Einmal von selbst: wer nur scrollt, sieht das erste Blatt an seinen Platz gehen ──
    var hoert = false, erledigt = false, bild = 0;
    function fortschritt() {
        bild = 0;
        if (erledigt || dran > 0) { vonSelbst(false); return; }
        var unten = wirt.getBoundingClientRect().bottom + window.scrollY;
        var ab = Math.max(12, unten - window.innerHeight * 0.98);
        var p = Math.max(0, Math.min(1, (window.scrollY - ab) / 320));
        if (p > 0 && !spiel) { zeigen(null); spiel = bereiten(); frei = false; }
        if (!spiel) return;
        if (p === 0) { abraeumen(); frei = true; return; }
        spiel.forEach(function (a) { a.currentTime = p * DAUER; });
        if (p === 1) { vonSelbst(false); ablegen(); }
    }
    function beiScroll() { if (!bild) bild = requestAnimationFrame(fortschritt); }
    function vonSelbst(an) {
        if (!an) erledigt = true;
        horchen(an);
    }
    function horchen(an) {
        an = an && !erledigt && !RUHIG.matches;
        if (an === hoert) return;
        hoert = an;
        window[an ? 'addEventListener' : 'removeEventListener']('scroll', beiScroll, { passive: true });
    }

    // ── Start ───────────────────────────────────────────────────────
    function los() {
        if (reihe || !intro.getClientRects().length) return;
        pult.appendChild(offen); pult.appendChild(zettel);
        reihe = window.AusbilderBlaetter.reihe(wirt, { stempel: L('Geprüft', 'Approved'), kw: L('KW', 'Wk') });
        zaehlen();
        legen(true);

        // Beim Scrollen ersetzt der Stempel den Knopf. Per Tab muss der Fokus wieder sichtbar sein.
        knopf.addEventListener('focus', function () {
            if (erledigt || !knopf.matches(':focus-visible')) return;
            vonSelbst(false);
            abraeumen();
            frei = true;
        });
        knopf.addEventListener('click', abzeichnen);
        fertig.querySelector('.abi-nochmal').addEventListener('click', vonVorn);
        if (!reihe) { wirt.hidden = true; return; }
        wirt.addEventListener('pointermove', function (e) { zeigen(e.clientX); });
        wirt.addEventListener('pointerdown', function (e) { zeigen(e.clientX); });
        ['pointerleave', 'pointercancel'].forEach(function (n) { wirt.addEventListener(n, function () { zeigen(null); }); });

        // Leinwandschrift: erst nach dem Laden der Webschrift stimmt „KW 49“ auf den Blaettern.
        if (document.fonts) document.fonts.ready.then(function () { reihe.neueFarben(); });
        new MutationObserver(function () { reihe.neueFarben(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
        var breite = wirt.clientWidth, hoehe = wirt.clientHeight;
        new ResizeObserver(function () {
            if (!wirt.clientWidth || (wirt.clientWidth === breite && wirt.clientHeight === hoehe)) return;
            breite = wirt.clientWidth; hoehe = wirt.clientHeight;
            if (spiel && !erledigt) { abraeumen(); frei = true; }
            legen(false); reihe.neuMessen();
        }).observe(wirt);
        new IntersectionObserver(function (e) { horchen(e[0].isIntersecting); }).observe(kopf);
    }

    // Wer angemeldet ist oder mit Link/Demo kommt, sieht diese Seite nur einen Augenblick, bis boot()
    // umschaltet: dann nichts aufbauen. Bleibt der Einstieg doch stehen (kein Betrieb am Konto, zurück
    // vom Formular), meldet boot() das mit „ab:infoseite“; der Zeitgeber ist nur der Notnagel.
    var gleichWeg = /[?&]demo/.test(location.search) || /[#&](w|firma)=/.test(location.hash);
    document.addEventListener('ab:infoseite', los);
    document.addEventListener('DOMContentLoaded', function () {
        try { gleichWeg = gleichWeg || !!(window.BHB2B && window.BHB2B.angemeldet()); } catch (e) { /* ohne Konto */ }
        if (gleichWeg) setTimeout(los, 3000); else los();
    });
})();
