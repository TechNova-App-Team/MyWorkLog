// ═══ POSTHOG PAGEVIEW — Standalone-Seiten ═══
// Anonyme, cookiefreie Seitenerfassung. IDENTISCHE Config zur SPA (index.template.html):
// keine Personenprofile, kein Cookie, Autocapture aus, Web Vitals an.
//
// Warum diese Datei existiert: Ohne sie laedt NUR die SPA ('/') PostHog — jede
// Standalone-Seite (/rechte-checker/, /berichtsheft/, …) waere im Dashboard UND im
// Live-Ticker unsichtbar, obwohl sie besucht wird. Mit dieser Datei feuert jeder
// Aufruf einen anonymen $pageview (+ Web-Vitals fuer die Ladezeit).
//
// Auf Localhost bewusst deaktiviert (kein Dev-Rauschen in den Prod-Zahlen).
// Adblocker duerfen das blocken — in der DSGVO ausdruecklich zugesagt.
/* mwlEvent(name, props) — Zwilling der Fassung in index.template.html (dort inline,
   weil sie vor den defer-Skripten stehen muss; die App laedt diese Datei nicht).
   Aendert sich eine der beiden, die andere nachziehen.
   Regeln: nur Zaehl-Events, NIE Inhalte (keine Zeiten, Notizen, Namen, Betraege).
   Steht bewusst VOR dem Localhost-Ausstieg unten: die Funktion existiert dann immer,
   und ohne posthog faellt sie still durch — sonst muesste jede Aufrufstelle raten. */
// opts: { transport: 'sendBeacon' } bei Klicks, die sofort die Seite verlassen —
// sonst bricht der Seitenwechsel den Versand ab.
window.mwlEvent = function (name, props, opts) {
    try {
        if (typeof posthog === 'undefined' || !posthog.capture) return;
        if (opts) posthog.capture(name, props || {}, opts);
        else posthog.capture(name, props || {});
    } catch (e) { /* Tracking darf die Seite nie kippen */ }
};

/* mwlPassWerben() — darf hier für den Ausbildungs-Pass geworben werden? Zwilling in
   index.template.html; ändert sich eine Fassung, die andere nachziehen (Test: tools/pass-werbung.test.mjs).
   Nein bei gültigem Pass (geschenkte Tage aus „Freunde einladen“ zählen nicht). Nein in der Play-Store-App: digitale Inhalte in einer Play-App laufen
   nach Googles Zahlungsrichtlinie über Play Billing, der Pass aber über Stripe (Befund 05.11.2026).
   mwl_twa allein reicht nicht: die TWA teilt den Speicher mit Chrome, deshalb zählt es nur zusammen
   mit display-mode standalone. Eine aus dem Browser installierte PWA ohne die Marke sieht die Werbung. */
window.mwlPassWerben = function () {
    try {
        var g = JSON.parse(localStorage.getItem('mwl_pass') || 'null');
        if (g && g.token && g.bis > Date.now() && !g.bonus) return false;
    } catch (e) {}
    // Mit Paketnamen: auch die Google-Such-App meldet sich als android-app://…
    var app = document.referrer.indexOf('android-app://de.myworklog.app') === 0 || /[?&]utm_source=android(&|$)/.test(location.search);
    try {
        if (app) localStorage.setItem('mwl_twa', '1');
        else if (localStorage.getItem('mwl_twa') && matchMedia('(display-mode: standalone)').matches) app = true;
    } catch (e) {}
    return !app;
};

/* Pass-Band der gemeinsamen Fußzeile (pages/footer/footer.html). Dort kann es nicht stehen: die Seiten
   setzen den Fuß per template.innerHTML ein, ein <script> darin läuft nie. version-loader.js kennen
   nur 25 von 160 Seiten mit Fuß, diese Datei 158. Das Band bleibt ohne dieses Skript versteckt.
   Nicht auf der Kasse, der Preisseite (dort steht schon alles), den Rechtstexten und bei anderen Zielgruppen. */
(function () {
    if (/^(\/en)?\/(kaufen|preise|agb|dsgvo|impressum|widerrufen|ausbilder|klasse)(\/|$)/i.test(location.pathname)) return;
    if (!window.mwlPassWerben()) return;
    function zeigen() {
        var b = document.getElementById('footerPass');
        if (!b) return false;
        b.hidden = false;
        var hinweis = b.querySelector('.footer-pass-text');
        var normal = hinweis && hinweis.textContent;
        var beginn = Date.parse('2026-12-19T00:00:00+01:00');
        var ende = Date.parse('2027-01-05T00:00:00+01:00');
        function aktionspreis() {
            var jetzt = Date.now();
            if (jetzt >= ende) return;
            if (jetzt < beginn) {
                if (beginn - jetzt < 2147483647) setTimeout(aktionspreis, beginn - jetzt);
                return;
            }
            hinweis.textContent = document.documentElement.lang === 'en'
                ? 'Save 20% until 4 January 2027. From €7.99, no subscription.'
                : 'Bis 4. Januar 2027 sparst du 20 %. Einmal zahlen ab 7,99 €, kein Abo.';
            // Zurueck zum normalen Satz, nicht ausblenden: ein ueber Mitternacht offener Tab verlor sonst das Band
            setTimeout(function () { hinweis.textContent = normal; }, ende - jetzt);
        }
        if (hinweis) aktionspreis();
        var a = b.querySelector('a');
        if (a) a.addEventListener('click', function () { window.mwlEvent('pass_werbung', { ort: 'fusszeile' }, { transport: 'sendBeacon' }); });
        return true;
    }
    if (zeigen()) return;
    var mo = new MutationObserver(function () { if (zeigen()) mo.disconnect(); });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 20000);
})();

/* Unbehandelte Fehler zaehlen — Zwilling der Fassung in index.template.html, Gruende dort.
   Kurz: keine Fehlermeldung (kann Nutzerdaten zitieren), nur Typ/Datei/Zeile, max. 5. */
(function () {
    var n = 0;
    function melde(art, err, datei, zeile, fehlt) {
        if (n >= 5 || typeof window.mwlEvent !== 'function') return;
        n++;
        var d = String(datei || '').split('?')[0].split('/').pop() || 'inline', typ = (err && err.name) || 'unbekannt';
        // 'aktion' = Datei:Zeile Typ: der Analytics-Proxy zeigt je Ereignis nur aktion
        // (sonst grund, datei) — mit dem nackten Dateinamen liess sich p2p-sync.js
        // (9 Meldungen, Oktober 2026) keiner Stelle zuordnen. Kein Meldungstext.
        window.mwlEvent('problem_js_fehler', {
            aktion: d + ':' + (zeile || 0) + ' ' + typ + (fehlt ? ' ' + fehlt : ''),
            art: art,
            typ: typ,
            datei: d,
            zeile: zeile || 0
        });
    }
    // Aus einer Browser-Erweiterung (Safari maskiert deren Adresse) — nicht unser Code, nicht behebbar.
    function erweiterung(quelle) {
        var s = String(quelle || ''), i = s.indexOf('://');
        return i !== -1 && /(-extension|webkit-masked-url)$/.test(s.slice(0, i));
    }
    // Abruf abgerissen (weitergeklickt, Funkloch): Safari ohne Stack, also „inline:0 TypeError“; belegt an
    // der gemeinsamen Fußzeile (/DSGVO/, 26.12.2026). Mit JS-Datei im Stack wird weiter gemeldet.
    function netzabriss(r, datei) {
        return !!r && r.name === 'TypeError' && /^(Load failed|Failed to fetch|NetworkError when attempting)/.test(r.message || '')
            && !/[.]js$/.test(String(datei).split('?')[0]);
    }
    function fehlenderName(err, m) {
        if (!err || err.name !== 'ReferenceError') return '';
        var w = m.split('ReferenceError: ').pop().split("Can't find variable: ").join('')
            .split('Cannot access ').join('').split(' ')[0].split("'").join('');
        return w.length <= 40 && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(w) ? w : '';
    }
    window.addEventListener('error', function (e) {
        if (!e || (e.target && e.target !== window && e.target.tagName)) return;   // Ladefehler von <img>/<script>, kein JS-Fehler
        var m = String(e.message || '');
        if (m === 'Script error.' || m.indexOf('ResizeObserver') !== -1 || erweiterung(e.filename)) return;
        melde('fehler', e.error, e.filename, e.lineno, fehlenderName(e.error, m));
    });
    // Hier (defer) sieht der Lauscher nur Skripte, die NACH ph-init.js scheitern.
    window.addEventListener('error', function (e) {
        var t = e && e.target;
        if (!t || t === window || t.tagName !== 'SCRIPT' || !t.src || t.src.indexOf(location.origin + '/') !== 0) return;
        melde('laden', { name: 'Ladefehler' }, t.src, 0);
    }, true);
    // Übersprungene Seitenwechsel (seitenwechsel.css, Cross-Document View Transitions seit
    // 15.10.2026) lehnen ready/finished ab: AbortError „Transition was skipped“, InvalidStateError
    // „…aborted because of invalid state“ — ohne Stack, also „inline:0“. Gemessen: erste Meldung
    // 16.10.2026, davor (Daten ab 06.10.) keine; bis 13.11. 163 Stück, die echte Fehler verdeckten.
    // Kein Fehler der Seite: der Browser springt nur ohne Übergang. An der Quelle abfangen (der
    // Lauscher kommt beim Einblenden evtl. zu spät, beim Verlassen nie) und im Zähler auslassen.
    function seitenwechsel(r) {
      return !!r && /^(AbortError|InvalidStateError|TimeoutError)$/.test(r.name || '') && /transition/i.test(String(r.message || ''));
    }
    ['pageswap', 'pagereveal'].forEach(function (typ) {
      window.addEventListener(typ, function (e) {
        var vt = e && e.viewTransition;
        if (vt) [vt.ready, vt.finished, vt.updateCallbackDone].forEach(function (p) { if (p && p.catch) p.catch(function () {}); });
      });
    });
    window.addEventListener('unhandledrejection', function (e) {
        var r = e && e.reason;
        if (seitenwechsel(r) || erweiterung(r && r.stack)) return;
        // Erste Stack-Zeile mit Adresse: "…(https://host/pfad.js?v=1:120:7)" → Datei + Zeile.
        var st = r && r.stack ? String(r.stack) : '', i = st.indexOf('http'), datei = '', zeile = 0;
        if (i !== -1) {
            var teile = st.slice(i).split(')')[0].split(' ')[0].split(String.fromCharCode(10))[0].split(':');
            zeile = +teile[teile.length - 2] || 0;
            datei = teile.slice(0, -2).join(':');
        }
        if (netzabriss(r, datei)) return;
        melde('promise', r, datei, zeile);
    });
})();

(function () {
    var h = location.hostname;
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '' || location.protocol === 'file:') return;

    // Schatten-Berichtsheft: jedes Skript auf der Seite koennte entschluesselte
    // Eintraege lesen. Auf einem Geraet mit Tresor laedt die Seite deshalb gar
    // keine fremde Bibliothek (Zusage in /schatten-berichtsheft/sicherheit/).
    // Ohne Tresor (Besucher der Erklaerseite) wird gezaehlt, aber nie
    // aufgezeichnet: beim Anlegen tippt man dort schon die ersten Eintraege.
    var schatten = /^(\/en)?\/(pages\/)?schatten-berichtsheft\/?$/i.test(location.pathname);
    if (schatten) {
        try { if (localStorage.getItem('schatten_tresor_da') || localStorage.getItem('schatten_vault')) return; }
        catch (e) { return; }
    }

    !function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+" (stub)"},o="capture identify alias people.set people.set_once set_config register register_once unregister opt_out_capturing has_opted_out_capturing opt_in_capturing reset isFeatureEnabled onFeatureFlags getFeatureFlag getFeatureFlagPayload reloadFeatureFlags group updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures getActiveMatchingSurveys getSurveys onSessionId".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);

    // Googles Play-Store-Pruefer oeffnet mehrmals taeglich / und /DSGVO/ und laedt unsere Skripte nicht:
    // 107 der 989 „Besucher“ in 30 Tagen und fast alle Ladefehler (gemessen 27.12.2026). PostHogs eigene
    // Bot-Liste kennt ihn nicht. Zwilling: ECHT im analytics-proxy (fuer den Altbestand).
    function mwlPruefer() { var a = navigator.userAgent || ''; return a === 'Google' || a.indexOf('PlayStore-Google') !== -1; }
    // Zugangs-Token stehen bei uns im #-Teil (#firma=, #w=, #p2p=, #fb=) oder in der Query
    // (?authorization_id= auf /ki-verbinden/). PostHog schickt $current_url & Co. VOLL mit —
    // bis 18.11.2026 lagen sie so in der Analytik (Audit). Eigene URLs gehen deshalb ohne
    // #-Teil und nur mit utm_*/ref raus. Zwilling in index.template.html bzw. ph-init.js.
    // Rekursiv (Web-Vitals legen $current_url in verschachtelte Objekte, Zweitpruefung 18.11.)
    // und fuer jeden myworklog.de-Host, nicht nur den aktuellen.
    function mwlUrlSauber(v, tiefe) {
        tiefe = tiefe || 0;
        if (v && typeof v === 'object' && tiefe < 5) {
            for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) v[k] = mwlUrlSauber(v[k], tiefe + 1);
            return v;
        }
        try {
            if (typeof v !== 'string' || v.indexOf('http') !== 0) return v;
            var u = new URL(v), h = u.hostname, q = new URLSearchParams();
            if (h !== location.hostname && h !== 'myworklog.de' && h.slice(-13) !== '.myworklog.de') return v;
            u.searchParams.forEach(function (w, k) { if (k.indexOf('utm_') === 0 || k === 'ref') q.append(k, w); });
            u.hash = ''; u.search = q.toString();
            return u.href;
        } catch (e) { return v; }
    }
    posthog.init('phc_yU64gT44sK6HkU4EvRote7oHGLiL9UhJgL6TXu2BRhUZ', {
        api_host: 'https://eu.i.posthog.com',
        person_profiles: 'never',
      before_send: function (ev) { if (mwlPruefer()) return null; try { var p = ev && ev.properties; if (p) for (var k in p) p[k] = mwlUrlSauber(p[k]); } catch (e) { /* nie blockieren */ } return ev; },
        autocapture: false,
        capture_pageview: true,
        capture_pageleave: true,
        capture_performance: true,   // Web Vitals (LCP/FCP/INP) — reine Messwerte, keine Personendaten
        persistence: 'localStorage',  // kein Cookie (Cookie-frei-Versprechen der Seite)
        // Die Datenschutzerklaerung nennt "Do Not Track" als Widerspruchsweg; posthog-js
        // ignoriert DNT ohne diese Zeile (Default false). Bis 09.12.2026 fehlte sie.
        respect_dnt: true,
        // Fest aus, nicht nur im PostHog-Projekt: im Ausbilder-Bereich stehen Wochentexte, und der
        // Vertrag fuer Betriebe (/ausbilder/vertrag/) nennt PostHog nicht als Empfaenger.
        disable_session_recording: true,
        disable_surveys: schatten,
    });
})();
