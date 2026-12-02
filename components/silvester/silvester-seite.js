// ═══ SILVESTER SEITE MODULE ═══
// Bringt das Feuerwerk auf die eigenständigen Seiten. Steht als normales Skript vor </head>, gleich neben
// weihnachten-seite.js und auf denselben Seiten (tools/silvester.test.mjs hält die Liste gleich); die
// übrigen Tage des Jahres endet es in der ersten Zeile, Stil und Szene lädt es nur im Fenster nach.
// Begründung, welche Seiten bewusst OHNE Deko bleiben: Kopf von weihnachten-seite.js.
//
// Gleicher Speicherschlüssel wie „Feuerwerk aus“ im Dashboard. „Ausblenden“ dort betrifft nur den Countdown.
// Der Schalter bleibt stehen und wechselt nur die Beschriftung (Grund: weihnachten-seite.js).
(function () {
    'use strict';
    try {
        const d = new Date(), M = d.getMonth(), T = d.getDate();
        const test = localStorage.getItem('mwl_silvester_test');
        const imFenster = (M === 11 && T >= 30) || (M === 0 && (T === 1 || (T === 2 && d.getHours() < 7))) || test === '1' || test === 'finale';
        if (!imFenster) return;
        // Schlüssel tragen das NEUE Jahr (siehe silvester.js)
        const NEU = M === 0 ? d.getFullYear() : d.getFullYear() + 1;
        const LS_RUHE = 'mwl_silvester_ruhe_' + NEU;

        const root = document.documentElement;
        const EN = function () { return root.lang === 'en'; };
        root.classList.add('mwl-silvester');
        if (localStorage.getItem(LS_RUHE) !== '1') root.classList.add('mwl-silvester-deko', 'mwl-silvester-seite');
        // Stylesheet auch bei ausgeschalteter Deko: es trägt den Schalter (siehe weihnachten-seite.js).
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = '/components/silvester/silvester-seite.css?v=71c6f54eea';
        document.head.appendChild(css);

        let szeneGeladen = false;
        function szeneStart() {
            if (window.SilvesterSzene) { window.SilvesterSzene.start(); return; }
            if (szeneGeladen) return;
            szeneGeladen = true;
            const s = document.createElement('script');
            s.src = '/components/silvester/silvester-szene.js?v=1d606426c3';
            s.onload = function () {
                if (window.SilvesterSzene && root.classList.contains('mwl-silvester-deko')) window.SilvesterSzene.start();
            };
            document.head.appendChild(s);
        }

        const start = function () {
            if (root.classList.contains('mwl-silvester-deko')) szeneStart();

            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'sv-seite-aus';
            function zeigen() {
                const an = root.classList.contains('mwl-silvester-deko');
                b.textContent = an ? (EN() ? 'Fireworks off' : 'Feuerwerk aus') : (EN() ? 'Fireworks on' : 'Feuerwerk an');
                b.setAttribute('aria-pressed', an ? 'true' : 'false');
            }
            b.addEventListener('click', function () {
                const an = !root.classList.contains('mwl-silvester-deko');
                root.classList.toggle('mwl-silvester-deko', an);
                root.classList.toggle('mwl-silvester-seite', an);
                try { localStorage.setItem(LS_RUHE, an ? '' : '1'); } catch (e) {}
                if (an) szeneStart();
                else if (window.SilvesterSzene) window.SilvesterSzene.stop();
                zeigen();
                if (typeof mwlEvent === 'function') mwlEvent('silvester', { aktion: an ? 'deko_an' : 'deko_aus' });
            });
            zeigen();
            document.body.appendChild(b);
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
    } catch (e) {}
})();
